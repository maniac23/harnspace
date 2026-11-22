import { lstatSync, statfsSync } from 'node:fs'
import { dirname, isAbsolute, relative, sep } from 'node:path'

import type { HomeRoot } from '../paths'

/**
 * The three path spellings the write path needs. A durable row is home-relative
 * so a moved home does not orphan it (`data.md`); execution resolves it back
 * against the injected root. Both conversions live here so the journal, the
 * backup and the managed record cannot disagree.
 */

export const storedPath = (home: HomeRoot, absolute: string): string =>
  home.isWithin(absolute) ? relative(home.root, absolute).split(sep).join('/') : absolute

export const resolveStoredPath = (home: HomeRoot, stored: string): string =>
  isAbsolute(stored) ? stored : home.resolve(stored)

/** The sibling a write stages beside its target (`write-path.md`, Staging). */
export const STAGE_PREFIX = '.agent-hub-stage-'

/** Where a restore parks the target it is replacing until verification. */
const STAGE_REPLACED_SUFFIX = '-replaced'

export const replacedStagePath = (stagePath: string): string => `${stagePath}${STAGE_REPLACED_SUFFIX}`

/** `lstat` without following a final symlink; a dangling link still exists. */
export const pathExists = (path: string): boolean => {
  try {
    lstatSync(path)
    return true
  } catch {
    return false
  }
}

/**
 * Free bytes on the volume holding `path`, walking up to the first ancestor that
 * exists so an absent target directory is not a reason to skip the check. Null
 * means the volume could not be read; the write then lets the filesystem decide
 * rather than inventing a refusal.
 */
export const availableBytesAt = (path: string): number | null => {
  let current = path
  for (;;) {
    try {
      const stats = statfsSync(current)
      return stats.bavail * stats.bsize
    } catch {
      const parent = dirname(current)
      if (parent === current) return null
      current = parent
    }
  }
}
