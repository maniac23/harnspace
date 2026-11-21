import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, readlinkSync, lstatSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import { compareBytes, isFinderJunk } from '../fs/naming'

/**
 * `backup-format.md`'s canonical tree hash. The managed baseline and a backup
 * describe the same tree, so this must stay byte-for-byte identical to the
 * backup's own implementation. Modes and timestamps are not part of it; paths,
 * types, contents and symlink targets are.
 *
 * `maxFiles` is `discovery.md`'s cap: a tree over it is listed but not hashed,
 * so a vendored skill cannot turn a scan into a hang. `null` means "not
 * hashed", exactly like a tree that could not be read.
 */

const EMPTY = ''

interface Entry {
  readonly type: 'file' | 'dir' | 'symlink'
  readonly path: string
  readonly value: string
}

const toEntryPath = (root: string, absolute: string): string => relative(root, absolute).split(sep).join('/')

interface Budget {
  files: number
}

const collect = (root: string, absolute: string, entries: Entry[], budget: Budget, maxFiles: number): boolean => {
  const stat = lstatSync(absolute)
  const path = toEntryPath(root, absolute)

  if (stat.isSymbolicLink()) {
    budget.files += 1
    if (budget.files > maxFiles) return false
    entries.push({ type: 'symlink', path, value: readlinkSync(absolute) })
    return true
  }

  if (stat.isDirectory()) {
    entries.push({ type: 'dir', path, value: EMPTY })
    for (const name of readdirSync(absolute).sort(compareBytes)) {
      if (isFinderJunk(name)) continue
      if (!collect(root, join(absolute, name), entries, budget, maxFiles)) return false
    }
    return true
  }

  budget.files += 1
  if (budget.files > maxFiles) return false

  entries.push({
    type: 'file',
    path,
    value: `sha256:${createHash('sha256').update(readFileSync(absolute)).digest('hex')}`,
  })
  return true
}

/**
 * The hash of the tree at `root`, or null when it cannot be read or exceeds the
 * file cap. A null is treated as a changed tree by the scan: a baseline that
 * cannot be reproduced is not evidence that nothing changed.
 */
export const treeHash = (root: string, maxFiles = Number.POSITIVE_INFINITY): string | null => {
  try {
    const entries: Entry[] = []
    if (!collect(root, root, entries, { files: 0 }, maxFiles)) return null
    entries.sort((left, right) => compareBytes(left.path, right.path))

    const hash = createHash('sha256')
    for (const entry of entries) hash.update(`${entry.type}\0${entry.path}\0${entry.value}\n`)
    return `sha256:${hash.digest('hex')}`
  } catch {
    return null
  }
}
