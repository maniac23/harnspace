/**
 * `discovery.md`'s caps, in one place so the two readers that need them cannot
 * disagree. They are starting values, not product promises: a fixture passes a
 * smaller set and exercises the hit without building ten thousand entries.
 */

export interface Caps {
  /** Entries a single source will list before it is truncated. */
  readonly maxEntries: number
  /** Files in one installation before its hash is skipped. */
  readonly maxFiles: number
  /** Bytes a single manifest or config file may hold. */
  readonly maxFileBytes: number
}

export const DEFAULT_CAPS: Caps = {
  maxEntries: 10_000,
  maxFiles: 5_000,
  maxFileBytes: 1024 * 1024,
}
