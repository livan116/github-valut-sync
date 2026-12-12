import { GitSync } from "./git-sync";
import { SyncResult } from "../types";

type ResultCallback = (result: SyncResult) => void;

/**
 * Debounces auto-sync: edits mark the vault dirty, and one sync runs once the
 * user has paused for `delayMs`. The sync engine serialises all git work, so a
 * sync requested while another is running simply waits its turn.
 */
export class SyncQueue {
  private dirty = false;
  private debounceTimer: number | null = null;
  private running = false;

  constructor(
    private gitSync: GitSync,
    private delayMs: () => number,
    private onStart: () => void,
    private onResult: ResultCallback
  ) {}

  /** Note a change and (re)start the debounce timer. */
  enqueue(): void {
    this.dirty = true;
    if (this.debounceTimer !== null) window.clearTimeout(this.debounceTimer);
    this.debounceTimer = window.setTimeout(() => void this.flush(), this.delayMs());
  }

  /** Sync now if there are pending changes (app going to background / closing). */
  async flushNow(): Promise<void> {
    if (this.debounceTimer !== null) {
      window.clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    await this.flush();
  }

  private async flush(): Promise<void> {
    this.debounceTimer = null;
    if (this.running || !this.dirty) return;

    this.running = true;
    this.dirty = false;
    try {
      this.onStart();
      this.onResult(await this.gitSync.sync());
    } finally {
      this.running = false;
      // Edits made while that sync was running need another pass.
      if (this.dirty && this.debounceTimer === null) {
        this.debounceTimer = window.setTimeout(() => void this.flush(), this.delayMs());
      }
    }
  }
}
