import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, readlinkSync, lstatSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import { compareBytes, isFinderJunk, isWriteArtefact } from '../fs/naming'

/**
 * `backup-format.md`'s canonical tree hash. The managed baseline and a backup
 * describe the same tree, so this must stay byte-for-byte identical to the
 * backup's own implementation. Modes and timestamps are not part of it; paths,
 * types, contents and symlink targets are.
 *
 * The scan's file cap is applied while the resource's file list is read; a tree
 * over it is Broken with `too-large` and never reaches this function. Capping
 * here as well would turn "not hashed" into a second, invisible reason.
 */

const EMPTY = ''

interface Entry {
  readonly type: 'file' | 'dir' | 'symlink'
  readonly path: string
  readonly value: string
}

const toEntryPath = (root: string, absolute: string): string => relative(root, absolute).split(sep).join('/')

const collect = (root: string, absolute: string, entries: Entry[]): void => {
  const stat = lstatSync(absolute)
  const path = toEntryPath(root, absolute)

  if (stat.isSymbolicLink()) {
    entries.push({ type: 'symlink', path, value: readlinkSync(absolute) })
    return
  }

  if (stat.isDirectory()) {
    entries.push({ type: 'dir', path, value: EMPTY })
    for (const name of readdirSync(absolute).sort(compareBytes)) {
      if (isFinderJunk(name) || isWriteArtefact(name)) continue
      collect(root, join(absolute, name), entries)
    }
    return
  }

  entries.push({
    type: 'file',
    path,
    value: `sha256:${createHash('sha256').update(readFileSync(absolute)).digest('hex')}`,
  })
}

/**
 * The hash of the tree at `root`, or null when it cannot be read. A null is
 * treated as a changed tree by the scan: a baseline that cannot be reproduced
 * is not evidence that nothing changed.
 */
export const treeHash = (root: string): string | null => {
  try {
    const entries: Entry[] = []
    collect(root, root, entries)
    entries.sort((left, right) => compareBytes(left.path, right.path))

    const hash = createHash('sha256')
    for (const entry of entries) hash.update(`${entry.type}\0${entry.path}\0${entry.value}\n`)
    return `sha256:${hash.digest('hex')}`
  } catch {
    return null
  }
}
