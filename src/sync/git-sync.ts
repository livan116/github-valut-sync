import * as git from "isomorphic-git";
import diff3Merge from "diff3";
import { requestUrl, DataAdapter } from "obsidian";
import { Buffer } from "buffer/";
import { createFsAdapter } from "./fs-adapter";
import { isHiddenPath } from "./paths";
import {
  GIT_AUTHOR_NAME,
  GIT_AUTHOR_EMAIL,
  GIT_DIR,
  DEFAULT_BRANCH,
} from "../constants";
import { ConflictFile, SyncResult } from "../types";

/** Persisted while a merge has conflicts that the user has not resolved yet. */
interface MergeState {
  /**
   * 2 for states written by this engine. States from 1.0.5 have no version:
   * their conflicted files contain conflict markers and the index holds
   * unmerged entries for them.
   */
  v?: 2;
  /** Remote commit being merged in (second parent of the eventual merge commit). */
  theirs: string;
  /** Files that still need a decision. */
  paths: string[];
}

/** Shape of GetRemoteInfoResult.refs (typed as `any` by isomorphic-git). */
interface RemoteRefs {
  heads?: Record<string, string>;
}

/** One file that differs between two trees. `null` means "absent". */
interface FileChange {
  path: string;
  from: string | null;
  to: string | null;
}

export type ConnectOutcome = "published" | "joined" | "reconnected";

export interface ResolveOutcome {
  /** Conflicts from the current merge that still need a decision. */
  remaining: number;
  /** Conflicts raised by the follow-up sync after the merge was completed. */
  newConflicts: ConflictFile[];
}

const LOCAL_BRANCH_REF = `refs/heads/${DEFAULT_BRANCH}`;
const TREE_MODE = "040000";
const LINE_RE = /^.*(\r?\n|$)/gm;

function errCode(err: unknown): string | undefined {
  return (err as { code?: string } | null)?.code;
}

/** A file is treated as text when its first 8 KB contain no NUL byte. */
function isText(bytes: Uint8Array): boolean {
  const n = Math.min(bytes.length, 8000);
  for (let i = 0; i < n; i++) if (bytes[i] === 0) return false;
  return true;
}

/**
 * Three-way line merge. Returns the merged text, or null when both sides
 * changed the same lines differently.
 */
function mergeText(ours: string, base: string, theirs: string): string | null {
  const split = (s: string) => s.match(LINE_RE) ?? [];
  let out = "";
  for (const region of diff3Merge(split(ours), split(base), split(theirs))) {
    if (region.ok) {
      out += region.ok.join("");
    } else {
      const a = region.conflict.a.join("");
      const b = region.conflict.b.join("");
      if (a !== b) return null; // a real conflict
      out += a; // both sides made the same change
    }
  }
  return out;
}

/** "Note.md" -> "Note (conflict 2026-12-10).md", unique within `taken`. */
function conflictCopyName(name: string, taken: Set<string>): string {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  const day = new Date().toISOString().slice(0, 10);
  let candidate = `${stem} (conflict ${day})${ext}`;
  for (let i = 2; taken.has(candidate); i++) {
    candidate = `${stem} (conflict ${day} ${i})${ext}`;
  }
  taken.add(candidate);
  return candidate;
}

// Custom HTTP client that uses Obsidian's requestUrl (mobile-safe, bypasses CORS)
const gitHttp = {
  async request({ url, method = "GET", headers = {}, body }: {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: AsyncIterableIterator<Uint8Array>;
  }) {
    let bodyBuffer: ArrayBuffer | undefined;
    if (body) {
      const chunks: Uint8Array[] = [];
      for await (const chunk of body) chunks.push(chunk);
      const total = chunks.reduce((n, c) => n + c.length, 0);
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.length; }
      bodyBuffer = merged.buffer;
    }

    const response = await requestUrl({
      url,
      method,
      headers,
      body: bodyBuffer,
      throw: false,
    });

    const arrayBuffer = response.arrayBuffer;
    async function* responseBody() {
      yield new Uint8Array(arrayBuffer);
    }

    return {
      url,
      method,
      statusCode: response.status,
      statusMessage: "OK",
      body: responseBody(),
      headers: response.headers,
    };
  },
};

/**
 * The sync engine.
 *
 * Every public method runs under one lock, so pull-on-open, auto-sync, manual
 * sync and conflict resolution can never interleave (issue #18: two syncs
 * running at once could commit a snapshot that was missing freshly pulled
 * files, which then went out as deletions).
 *
 * Merging and applying remote changes is done here rather than with
 * isomorphic-git's merge/checkout, so that:
 * - Obsidian's config folder is never tracked or overwritten (issue #19);
 * - a file deleted on one device but edited on another keeps the edit;
 * - a file being edited while a sync is in flight is never overwritten;
 * - the branch only moves after the vault has been updated, so an interrupted
 *   sync can never be mistaken for local deletions.
 */
export class GitSync {
  private fs: ReturnType<typeof createFsAdapter>;
  private adapter: DataAdapter;
  private dir: string;
  private token: string;
  private username: string;
  private remoteUrl: string;
  private isInternal: (path: string) => boolean;
  private isExcluded: (path: string) => boolean;
  private lock: Promise<unknown> = Promise.resolve();

  constructor(
    adapter: DataAdapter,
    vaultPath: string,
    token: string,
    username: string,
    repoName: string,
    isInternal: (path: string) => boolean,
    isExcluded: (path: string) => boolean
  ) {
    this.adapter = adapter;
    this.fs = createFsAdapter(adapter, vaultPath);
    this.dir = vaultPath;
    this.token = token;
    this.username = username;
    this.remoteUrl = `https://github.com/${username}/${repoName}.git`;
    this.isInternal = isInternal;
    this.isExcluded = isExcluded;
  }

  // ── Plumbing ──────────────────────────────────────────────────────────────

  /** Run `fn` after every previously started operation has finished. */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.lock.then(fn, fn);
    this.lock = run.catch(() => undefined);
    return run;
  }

  private abs(path: string): string {
    return `${this.dir}/${path}`;
  }

  /** Base options shared by ALL git operations (local and network) */
  private gitOpts() {
    return {
      fs: this.fs,
      http: gitHttp,
      dir: this.dir,
      author: { name: GIT_AUTHOR_NAME, email: GIT_AUTHOR_EMAIL },
    };
  }

  /**
   * Extra options for NETWORK operations (push / fetch).
   *
   * isomorphic-git strips credentials from remote URLs before sending requests.
   * We must supply them via `onAuth` so every push/fetch is authenticated.
   * We also pass `url` directly so the library does not have to read `.git/config`.
   */
  private netOpts() {
    const token = this.token;
    const username = this.username;
    return {
      ...this.gitOpts(),
      url: this.remoteUrl,
      onAuth: () => ({ username, password: token }),
      onAuthFailure: () => {
        throw new Error("GitHub authentication failed. Please reconnect your account in Git Sync settings.");
      },
    };
  }

  /** True if HEAD resolves to a commit, i.e. the local repository is usable. */
  async isInitialized(): Promise<boolean> {
    try {
      await git.resolveRef({ fs: this.fs, dir: this.dir, ref: "HEAD" });
      return true;
    } catch {
      return false;
    }
  }

  private async hasLocalBranch(): Promise<boolean> {
    try {
      await git.resolveRef({ fs: this.fs, dir: this.dir, ref: LOCAL_BRANCH_REF });
      return true;
    } catch {
      return false;
    }
  }

  private localHead(): Promise<string> {
    return git.resolveRef({ fs: this.fs, dir: this.dir, ref: LOCAL_BRANCH_REF });
  }

  private async setLocalHead(oid: string): Promise<void> {
    await git.writeRef({ fs: this.fs, dir: this.dir, ref: LOCAL_BRANCH_REF, value: oid, force: true });
  }

  private async ensureRemote(): Promise<void> {
    try {
      await git.deleteRemote({ fs: this.fs, dir: this.dir, remote: "origin" });
    } catch { /* didn't exist yet */ }
    await git.addRemote({ fs: this.fs, dir: this.dir, remote: "origin", url: this.remoteUrl });
  }

  /**
   * Remove a missing or half-written `.git` folder. A failed clone in older
   * versions deleted every file inside `.git` but kept the folders, which made
   * the next commit crash with "Cannot read properties of null (reading
   * 'startsWith')" (issue #19).
   */
  private async resetGitDir(): Promise<void> {
    try {
      if (await this.adapter.exists(GIT_DIR)) await this.adapter.rmdir(GIT_DIR, true);
    } catch { /* nothing to remove */ }
  }

  /**
   * Fetch from origin. Returns the remote branch tip oid, or null ONLY when the
   * remote has no commits yet. Real failures (network, auth, server errors) are
   * thrown so they surface to the user instead of being mistaken for "nothing
   * to pull" (issue #4).
   */
  private async safeFetch(): Promise<string | null> {
    const info = await git.getRemoteInfo({
      http: gitHttp,
      url: this.remoteUrl,
      onAuth: () => ({ username: this.username, password: this.token }),
    });
    // isomorphic-git types `refs` as any; narrow it to the shape it actually returns.
    const heads = (info.refs as RemoteRefs | undefined)?.heads;
    if (!heads?.[DEFAULT_BRANCH]) return null;

    const res = await git.fetch({
      ...this.netOpts(),
      ref: DEFAULT_BRANCH,
      singleBranch: true,
    });
    return (
      res.fetchHead ??
      (await git.resolveRef({
        fs: this.fs,
        dir: this.dir,
        ref: `refs/remotes/origin/${DEFAULT_BRANCH}`,
      }))
    );
  }

  /** Read a file's bytes, or null if it does not exist. */
  private async readDisk(path: string): Promise<Uint8Array | null> {
    try {
      return (await this.fs.promises.readFile(this.abs(path))) as Buffer;
    } catch {
      return null;
    }
  }

  /** Git object id of a file on disk, or null if it does not exist. */
  private async diskOid(path: string): Promise<string | null> {
    const bytes = await this.readDisk(path);
    if (!bytes) return null;
    return (await git.hashBlob({ object: bytes })).oid;
  }

  /** Whether this device uploads changes to `path`. */
  private isUploadable(path: string): boolean {
    return !this.isInternal(path) && !isHiddenPath(path) && !this.isExcluded(path);
  }

  /** Every vault file that may be uploaded (used before the first commit). */
  private async listVaultFiles(folder = ""): Promise<string[]> {
    const out: string[] = [];
    const listing = await this.adapter.list(folder);
    for (const file of listing.files) {
      if (this.isUploadable(file)) out.push(file);
    }
    for (const sub of listing.folders) {
      if (!this.isInternal(sub) && !isHiddenPath(sub)) out.push(...(await this.listVaultFiles(sub)));
    }
    return out;
  }

  // ── Committing local changes ──────────────────────────────────────────────

  /**
   * Stage every local change (additions, edits, deletions) and commit.
   * Internal paths are never staged: if the repository already contains them
   * (put there by another git tool), they stay exactly as they are.
   *
   * Returns the new commit id, or null if there was nothing to commit.
   * Passing `parents` always creates a commit (used to complete a merge).
   */
  private async commitLocal(message: string, parents?: string[]): Promise<string | null> {
    const born = await this.hasLocalBranch();
    let changed = false;

    if (born) {
      // Internal paths are filtered out here, so whatever the index holds for
      // them (the repository's copy, kept in step by applyTree) is committed
      // unchanged.
      const rows = await git.statusMatrix({
        fs: this.fs,
        dir: this.dir,
        filter: (f) => this.isUploadable(f),
      });
      for (const [file, head, work, stage] of rows) {
        if (head === 1 && work === 1 && stage === 1) continue;
        if (work === 0) {
          if (stage !== 0) await git.remove({ fs: this.fs, dir: this.dir, filepath: file });
          if (head !== 0 || stage !== 0) changed = true;
          continue;
        }
        const staged = (work === 1 && stage === 1) || (work === 2 && stage === 2);
        if (!staged) {
          try {
            await git.add({ fs: this.fs, dir: this.dir, filepath: file, force: true });
          } catch { continue; /* unreadable file: try again next sync */ }
        }
        changed = true;
      }
    } else {
      for (const file of await this.listVaultFiles()) {
        try {
          // Not forced: a .gitignore in the vault is respected, as statusMatrix does above.
          await git.add({ fs: this.fs, dir: this.dir, filepath: file });
          changed = true;
        } catch { /* unreadable file: try again next sync */ }
      }
    }

    if (!parents && !changed) return null;
    try {
      return await git.commit({
        ...this.gitOpts(),
        message,
        ...(parents ? { parent: parents } : { disallowEmpty: born }),
      });
    } catch (err) {
      if (errCode(err) === "EmptyCommitError") return null;
      throw err;
    }
  }

  // ── Merging ───────────────────────────────────────────────────────────────

  /** Entries of a tree (or of a commit's tree), keyed by name. */
  private async entries(treeish: string | null): Promise<Map<string, git.TreeEntry>> {
    const map = new Map<string, git.TreeEntry>();
    if (!treeish) return map;
    const { tree } = await git.readTree({ fs: this.fs, dir: this.dir, oid: treeish });
    for (const entry of tree) map.set(entry.path, entry);
    return map;
  }

  private async blob(oid: string): Promise<Uint8Array> {
    return (await git.readBlob({ fs: this.fs, dir: this.dir, oid })).blob;
  }

  /**
   * Three-way merge of two trees. Returns the merged tree id (null when it
   * would be empty) and appends unresolved text conflicts to `conflicts`.
   * In the merged tree a conflicted file keeps this device's version until the
   * user decides.
   */
  private async mergeTrees(
    ours: string | null,
    base: string | null,
    theirs: string | null,
    prefix: string,
    conflicts: string[]
  ): Promise<string | null> {
    const [o, b, t] = await Promise.all([this.entries(ours), this.entries(base), this.entries(theirs)]);
    const names = new Set([...o.keys(), ...b.keys(), ...t.keys()]);
    const taken = new Set(names);
    const out: git.TreeEntry[] = [];

    for (const name of names) {
      const path = prefix ? `${prefix}/${name}` : name;
      const eo = o.get(name);
      const eb = b.get(name);
      const et = t.get(name);
      const all = [eo, eb, et];

      if (this.isInternal(path)) {
        // Never changed by this engine and never a conflict: carry over
        // whatever another tool (or an older version) put in the repository.
        // Removing it would make devices still on 1.0.5 delete their own
        // config folder, plugins included.
        const keep = (eo?.oid ?? null) === (eb?.oid ?? null) ? et : eo;
        if (keep) out.push(keep);
        continue;
      }

      if (all.some((e) => e?.type === "tree")) {
        if (all.every((e) => !e || e.type === "tree")) {
          const sub = await this.mergeTrees(eo?.oid ?? null, eb?.oid ?? null, et?.oid ?? null, path, conflicts);
          if (sub) out.push({ mode: TREE_MODE, path: name, oid: sub, type: "tree" });
        } else {
          // A file on one side and a folder on the other: keep this device's.
          const keep = eo ?? et;
          if (keep) out.push(keep);
        }
        continue;
      }

      const same = (x?: git.TreeEntry, y?: git.TreeEntry) => (x?.oid ?? null) === (y?.oid ?? null);
      if (same(eo, et)) { if (eo) out.push(eo); continue; }
      if (same(eo, eb)) { if (et) out.push(et); continue; } // only the remote changed it
      if (same(et, eb)) { if (eo) out.push(eo); continue; } // only this device changed it
      // Changed on both sides. Deleted on one side but edited on the other: keep the edit.
      if (!eo) { out.push(et!); continue; }
      if (!et) { out.push(eo); continue; }

      if (eo.type !== "blob" || et.type !== "blob") { out.push(eo); continue; } // e.g. submodules

      const [ob, tb] = await Promise.all([this.blob(eo.oid), this.blob(et.oid)]);
      const bb = eb && eb.type === "blob" ? await this.blob(eb.oid) : new Uint8Array(0);
      if (isText(ob) && isText(tb) && isText(bb)) {
        const dec = new TextDecoder();
        const merged = mergeText(dec.decode(ob), dec.decode(bb), dec.decode(tb));
        if (merged !== null) {
          const oid = await git.writeBlob({ fs: this.fs, dir: this.dir, blob: Buffer.from(merged, "utf8") });
          out.push({ ...eo, oid });
        } else {
          out.push(eo);
          conflicts.push(path);
        }
        continue;
      }
      // Binary (attachments): keep both, the remote one under a "conflict" name.
      out.push(eo);
      out.push({ ...et, path: conflictCopyName(name, taken) });
    }

    if (out.length === 0) return null;
    return git.writeTree({ fs: this.fs, dir: this.dir, tree: out });
  }

  /** Files that differ between two trees (or commits). */
  private async diffTrees(from: string | null, to: string | null, prefix: string, changes: FileChange[]): Promise<void> {
    const [a, b] = await Promise.all([this.entries(from), this.entries(to)]);
    for (const name of new Set([...a.keys(), ...b.keys()])) {
      const path = prefix ? `${prefix}/${name}` : name;
      const ea = a.get(name);
      const eb = b.get(name);
      if (ea?.oid === eb?.oid) continue;
      const oidIf = (e: git.TreeEntry | undefined, type: string) => (e?.type === type ? e.oid : null);
      const [aTree, bTree] = [oidIf(ea, "tree"), oidIf(eb, "tree")];
      const [aFile, bFile] = [oidIf(ea, "blob"), oidIf(eb, "blob")];
      if (aTree || bTree) await this.diffTrees(aTree, bTree, path, changes);
      if (aFile || bFile) changes.push({ path, from: aFile, to: bFile });
    }
  }

  private async ensureFolder(folder: string): Promise<void> {
    let current = "";
    for (const part of folder.split("/")) {
      current = current ? `${current}/${part}` : part;
      if (!(await this.adapter.exists(current))) {
        try { await this.adapter.mkdir(current); } catch { /* created concurrently */ }
      }
    }
  }

  /**
   * Bring the vault from tree `from` to tree `to` and update the index to
   * match. A file whose content on disk is no longer what `from` says (it was
   * edited while this sync was running) is left alone; the next sync commits
   * that edit.
   */
  private async applyTree(from: string | null, to: string): Promise<void> {
    const changes: FileChange[] = [];
    await this.diffTrees(from, to, "", changes);

    // The index always ends up matching `to`, even for a file left alone on
    // disk. The next commit then sees that file as a local change (an edit
    // made during the sync is uploaded) or, for a path this device does not
    // upload, keeps the repository's version instead of deleting it.
    const touchedFolders = new Set<string>();
    for (const change of changes.filter((c) => c.to === null)) {
      try {
        await git.remove({ fs: this.fs, dir: this.dir, filepath: change.path });
      } catch { /* not in the index */ }
      if (this.isInternal(change.path)) continue; // index only, never the disk
      const onDisk = await this.diskOid(change.path);
      if (onDisk !== null && onDisk !== change.from) continue; // edited meanwhile: keep it
      if (onDisk !== null) await this.fs.promises.unlink(this.abs(change.path));
      const parts = change.path.split("/");
      for (let i = parts.length - 1; i > 0; i--) touchedFolders.add(parts.slice(0, i).join("/"));
    }

    // Remove folders the deletions left empty, deepest first.
    for (const folder of [...touchedFolders].sort((x, y) => y.length - x.length)) {
      try {
        const listing = await this.adapter.list(folder);
        if (listing.files.length === 0 && listing.folders.length === 0) {
          await this.adapter.rmdir(folder, false);
        }
      } catch { /* already gone */ }
    }

    for (const change of changes) {
      const to = change.to;
      if (to === null) continue;
      // An explicit oid stores zeroed stats, so a later scan re-reads the file.
      const recordInIndexOnly = () =>
        git.updateIndex({ fs: this.fs, dir: this.dir, filepath: change.path, oid: to, mode: 0o100644, add: true });

      if (this.isInternal(change.path)) {
        // Keep the repository's copy in the index so commits carry it over;
        // the device's own config on disk is never touched.
        await recordInIndexOnly();
        continue;
      }
      const onDisk = await this.diskOid(change.path);
      if (onDisk !== to && onDisk !== null && onDisk !== change.from) {
        // Edited meanwhile (or a different local file this device does not
        // upload): keep the file, record the incoming version in the index.
        await recordInIndexOnly();
        continue;
      }
      if (onDisk !== to) {
        const slash = change.path.lastIndexOf("/");
        if (slash > 0) await this.ensureFolder(change.path.slice(0, slash));
        await this.fs.promises.writeFile(this.abs(change.path), await this.blob(to));
      }
      await git.add({ fs: this.fs, dir: this.dir, filepath: change.path, force: true });
    }
  }

  /**
   * Merge the fetched remote commit into the local branch and apply the result
   * to the vault. Returns the conflicts that need a decision (empty when clean).
   */
  private async integrate(remote: string): Promise<ConflictFile[]> {
    const local = await this.localHead();
    if (local === remote) return [];

    try {
      if (await git.isDescendent({ fs: this.fs, dir: this.dir, oid: local, ancestor: remote, depth: -1 })) {
        return []; // only this device has new commits
      }
    } catch { /* fall through to a full merge */ }

    let bases = await git.findMergeBase({ fs: this.fs, dir: this.dir, oids: [local, remote] }) as string[];
    if (bases.length === 0 && (await this.adapter.exists(`${GIT_DIR}/shallow`))) {
      // Shallow clones made by old versions lack the history to find a base.
      await git.fetch({ ...this.netOpts(), ref: DEFAULT_BRANCH, singleBranch: true, depth: 2147483647 });
      bases = await git.findMergeBase({ fs: this.fs, dir: this.dir, oids: [local, remote] }) as string[];
    }
    const base = bases[0] ?? null;

    if (base === local) {
      // Fast-forward: only the remote has new commits.
      await this.applyTree(local, remote);
      await this.setLocalHead(remote);
      return [];
    }

    const conflicts: string[] = [];
    const merged =
      (await this.mergeTrees(local, base, remote, "", conflicts)) ??
      (await git.writeTree({ fs: this.fs, dir: this.dir, tree: [] }));

    if (conflicts.length === 0) {
      const commit = await git.commit({
        ...this.gitOpts(),
        message: "sync: merge remote changes",
        tree: merged,
        parent: [local, remote],
        noUpdateBranch: true,
      });
      await this.applyTree(local, commit);
      await this.setLocalHead(commit);
      return [];
    }

    // Apply everything that merged cleanly; conflicted files keep this
    // device's version until the user decides.
    await this.applyTree(local, merged);
    const state: MergeState = { v: 2, theirs: remote, paths: conflicts };
    await this.writeMergeState(state);
    return this.buildConflicts(state);
  }

  // ── Pending-merge state (survives restarts) ──────────────────────────────

  private get mergeStatePath(): string {
    return this.abs(`${GIT_DIR}/MULTISYNC_MERGE.json`);
  }

  private async readMergeState(): Promise<MergeState | null> {
    try {
      const raw = (await this.fs.promises.readFile(this.mergeStatePath, {
        encoding: "utf8",
      })) as string;
      return JSON.parse(raw) as MergeState;
    } catch {
      return null;
    }
  }

  private async writeMergeState(state: MergeState | null): Promise<void> {
    if (state) {
      await this.fs.promises.writeFile(this.mergeStatePath, JSON.stringify(state));
    } else {
      await this.fs.promises.unlink(this.mergeStatePath);
    }
  }

  private async buildConflicts(state: MergeState): Promise<ConflictFile[]> {
    const dec = new TextDecoder();
    const head = await this.localHead();
    const out: ConflictFile[] = [];
    for (const path of state.paths) {
      const mine = await this.readDisk(path); // this device's version
      out.push({
        path,
        ours: mine ? dec.decode(mine) : await this.readBlobText(head, path),
        theirs: await this.readBlobText(state.theirs, path),
      });
    }
    return out;
  }

  /**
   * Drop a merge left unfinished by 1.0.5, so it is redone by this engine.
   * 1.0.5 left conflict markers in the files (desktop) or never applied the
   * other device's clean changes (mobile), and unmerged entries in the index.
   * Conflicted files still holding markers go back to this device's last
   * committed version; a file the user already edited by hand is kept.
   */
  private async dropLegacyMerge(state: MergeState): Promise<void> {
    const head = await this.localHead();
    for (const path of state.paths) {
      try {
        await git.remove({ fs: this.fs, dir: this.dir, filepath: path });
      } catch { /* not in the index */ }
      const onDisk = await this.readDisk(path);
      if (!onDisk || !/^<{7} /m.test(new TextDecoder().decode(onDisk))) continue;
      try {
        const { blob } = await git.readBlob({ fs: this.fs, dir: this.dir, oid: head, filepath: path });
        await this.fs.promises.writeFile(this.abs(path), blob);
      } catch {
        await this.fs.promises.unlink(this.abs(path)); // not in this device's last commit
      }
    }
    await this.writeMergeState(null);
  }

  private async readBlobText(oid: string, filepath: string): Promise<string> {
    try {
      const { blob } = await git.readBlob({ fs: this.fs, dir: this.dir, oid, filepath });
      return new TextDecoder().decode(blob);
    } catch {
      return "";
    }
  }

  // ── Fetch / merge / push ──────────────────────────────────────────────────

  /**
   * Fetch, merge and push. If another device pushes in between, fetch and
   * merge again (a few times) instead of failing.
   */
  private async exchange(): Promise<ConflictFile[]> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const remote = await this.safeFetch();
      if (remote) {
        const conflicts = await this.integrate(remote);
        if (conflicts.length > 0) return conflicts;
      }
      if (remote === (await this.localHead())) return []; // nothing to push
      try {
        await git.push({ ...this.netOpts(), ref: DEFAULT_BRANCH });
        return [];
      } catch (err) {
        if (errCode(err) !== "PushRejectedError") throw err;
      }
    }
    throw new Error("Another device kept pushing during this sync. Your changes are saved; the next sync will send them.");
  }

  /**
   * Connect this vault to the remote repository (which must already exist).
   * Works whether the vault is empty or already has notes: local notes are
   * committed first and then merged with the remote, so nothing is
   * overwritten. Never touches the config folder.
   */
  connect(): Promise<ConnectOutcome> {
    return this.exclusive(() => this.connectInner());
  }

  private async connectInner(): Promise<ConnectOutcome> {
    if (await this.isInitialized()) {
      await this.ensureRemote();
      return "reconnected";
    }

    await this.resetGitDir();
    await git.init({ fs: this.fs, dir: this.dir, defaultBranch: DEFAULT_BRANCH });
    await this.ensureRemote();
    const remote = await this.safeFetch();
    const local = await this.commitLocal("sync: vault snapshot before first sync");

    if (!local) {
      if (remote) {
        await this.applyTree(null, remote);
        await this.setLocalHead(remote);
      } else {
        await git.commit({ ...this.gitOpts(), message: "sync: initial vault snapshot" });
      }
    }
    return remote ? "joined" : "published";
  }

  /**
   * Full sync: commit local changes, fetch, merge, push.
   * Used for auto-sync, manual sync, and on open / resume.
   */
  sync(): Promise<SyncResult> {
    return this.exclusive(async () => {
      try {
        const conflicts = await this.syncInner();
        return { success: conflicts.length === 0, conflictFiles: conflicts };
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error);
        return { success: false, conflictFiles: [], error: msg };
      }
    });
  }

  /** The body of sync(); callers must hold the lock. Returns open conflicts. */
  private async syncInner(): Promise<ConflictFile[]> {
    if (!(await this.isInitialized())) await this.connectInner(); // repair a damaged .git

    const pending = await this.readMergeState();
    if (pending?.v === 2) return this.buildConflicts(pending);
    if (pending) await this.dropLegacyMerge(pending);

    const now = new Date().toISOString().replace("T", " ").slice(0, 19);
    await this.commitLocal(`sync: ${now}`);
    return this.exchange();
  }

  /**
   * Record the user's decision for one conflicted file. When the last file is
   * resolved the merge is committed (with both parents) and synced.
   */
  resolveConflict(filepath: string, resolvedContent: string): Promise<ResolveOutcome> {
    return this.exclusive(async () => {
      const state = await this.readMergeState();
      if (!state) return { remaining: 0, newConflicts: [] };

      await this.fs.promises.writeFile(this.abs(filepath), resolvedContent);
      if (state.v !== 2) {
        // A conflict left by 1.0.5: keep this decision and redo the merge.
        return { remaining: 0, newConflicts: await this.syncInner() };
      }
      state.paths = state.paths.filter((p) => p !== filepath);
      if (state.paths.length > 0) {
        await this.writeMergeState(state);
        return { remaining: state.paths.length, newConflicts: [] };
      }

      await this.commitLocal("sync: merge remote changes", [await this.localHead(), state.theirs]);
      await this.writeMergeState(null);
      return { remaining: 0, newConflicts: await this.exchange() };
    });
  }
}
