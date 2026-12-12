/**
 * Path rules shared by the sync engine and the plugin.
 *
 * Two kinds of paths are kept out of sync, with different strength:
 *
 * - INTERNAL paths (the git directory, Obsidian's config folder, Obsidian's
 *   trash) are never uploaded, never written from the remote and never deleted
 *   locally. The config folder holds this plugin's data.json (with the GitHub
 *   token) and per-device files that made a fresh device's first download
 *   collide (issue #19). If another git tool committed them, the repository's
 *   copy is carried over unchanged rather than removed: removing it would make
 *   devices still on 1.0.5 delete their own config folder.
 *
 * - EXCLUDED paths (the user's patterns in settings) are simply not uploaded
 *   from this device. Patterns are per device, so they never delete anything
 *   that another device synced.
 */

/** Builds the matcher for paths that must never be tracked or touched. */
export function makeInternalMatcher(configDir: string): (path: string) => boolean {
  const roots = new Set([".git", ".trash", configDir.replace(/\/+$/, "")]);
  return (path: string) => {
    const first = path.split("/")[0];
    return roots.has(first);
  };
}

/**
 * Hidden paths (any part starting with "."), such as `.DS_Store` or other
 * plugins' data folders. Obsidian does not show them as vault files, and
 * earlier versions never uploaded them, so they are not uploaded now either.
 * Hidden files that are already in the repository are still downloaded.
 */
export function isHiddenPath(path: string): boolean {
  return path.split("/").some((part) => part.startsWith("."));
}

/**
 * Builds the matcher for the user's exclude patterns. `*` matches any run of
 * characters (including `/`), and a pattern also covers everything inside a
 * folder of that name.
 */
export function makeExcludeMatcher(patterns: string[]): (path: string) => boolean {
  const regexes = patterns
    .map((p) => p.trim().replace(/\/+$/, ""))
    .filter(Boolean)
    .map((p) => {
      const escaped = p.replace(/[.+^${}()|[\]\\?]/g, "\\$&").replace(/\*/g, ".*");
      return new RegExp(`^${escaped}(/.*)?$`);
    });
  return (path: string) => regexes.some((re) => re.test(path));
}
