declare module "diff3" {
  /** One region of a three-way merge: either agreed lines or a conflict. */
  export type Diff3Region<T> =
    | { ok: T[]; conflict?: undefined }
    | { ok?: undefined; conflict: { a: T[]; aIndex: number; o: T[]; oIndex: number; b: T[]; bIndex: number } };

  /** Three-way merge of `a` and `b`, both derived from `o`. */
  export default function diff3Merge<T>(a: T[], o: T[], b: T[]): Diff3Region<T>[];
}
