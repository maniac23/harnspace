import { createHash } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmSync,
  symlinkSync,
} from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'

import { compareBytes, isFinderJunk, isWriteArtefact } from '../fs/naming'

/**
 * The byte-for-byte half of the write path. A backup, a staged copy and a
 * verification read all use the same traversal, so a tree copied out and back
 * is the tree that was hashed. Modes and symlink targets are preserved;
 * timestamps, xattrs and ACLs are not (`backup-format.md`).
 */

export interface TreeEntry {
  /** Relative to the tree root, `/`-separated; `''` is the root itself. */
  readonly path: string
  readonly type: 'file' | 'dir' | 'symlink'
  readonly mode: number
  readonly size?: number
  /** `sha256:<hex>`; files only. */
  readonly hash?: string
  /** The link text; symlinks only. */
  readonly symlinkTarget?: string
}

/** A symlink that resolves outside the tree it was found in. */
export class EscapingSymlinkError extends Error {
  constructor(
    readonly path: string,
    readonly target: string,
  ) {
    super(`symlink escapes the tree: ${path} -> ${target}`)
    this.name = 'EscapingSymlinkError'
  }
}

const toEntryPath = (root: string, absolute: string): string => relative(root, absolute).split(sep).join('/')

const isWithinDirectory = (candidate: string, root: string): boolean =>
  candidate === root || candidate.startsWith(`${root}${sep}`)

const hashFile = (absolute: string): string =>
  `sha256:${createHash('sha256').update(readFileSync(absolute)).digest('hex')}`

const collect = (root: string, absolute: string, entries: TreeEntry[]): void => {
  const stat = lstatSync(absolute)
  const path = toEntryPath(root, absolute)

  if (stat.isSymbolicLink()) {
    const target = readlinkSync(absolute)
    const resolved = resolve(dirname(absolute), target)
    if (!isWithinDirectory(resolved, root)) throw new EscapingSymlinkError(absolute, target)
    entries.push({ path, type: 'symlink', mode: stat.mode & 0o7777, symlinkTarget: target })
    return
  }

  if (stat.isDirectory()) {
    entries.push({ path, type: 'dir', mode: stat.mode & 0o7777 })
    for (const name of readdirSync(absolute).sort(compareBytes)) {
      if (isFinderJunk(name) || isWriteArtefact(name)) continue
      collect(root, join(absolute, name), entries)
    }
    return
  }

  entries.push({
    path,
    type: 'file',
    mode: stat.mode & 0o7777,
    size: stat.size,
    hash: hashFile(absolute),
  })
}

/**
 * Every file, directory and symlink below `root`, sorted by path in byte order.
 * Throws `EscapingSymlinkError` rather than following a link out of the tree;
 * the plan turns that into a conflict.
 */
export const collectTree = (root: string): TreeEntry[] => {
  const entries: TreeEntry[] = []
  collect(root, root, entries)
  return entries.sort((left, right) => compareBytes(left.path, right.path))
}

/**
 * Copy `source` into `destination`. The destination is created when absent; an
 * existing empty directory is reused as a backup's `files/` root. A symlink at
 * the root is copied as a link — a remove of a symlinked skill backs up the
 * link, so a restore must reproduce it rather than its referent.
 */
export const copyTree = (source: string, destination: string): void => {
  const root = lstatSync(source)
  if (!root.isDirectory() && !root.isSymbolicLink()) throw new Error(`not a directory: ${source}`)

  const copy = (from: string, to: string): void => {
    const stat = lstatSync(from)
    if (stat.isSymbolicLink()) {
      symlinkSync(readlinkSync(from), to)
      return
    }
    if (stat.isDirectory()) {
      mkdirSync(to, { recursive: true })
      chmodSync(to, stat.mode & 0o7777)
      for (const name of readdirSync(from).sort(compareBytes)) {
        if (isFinderJunk(name) || isWriteArtefact(name)) continue
        copy(join(from, name), join(to, name))
      }
      return
    }
    copyFileSync(from, to)
    chmodSync(to, stat.mode & 0o7777)
  }

  copy(source, destination)
}

/** Remove a tree if it exists; a swept stage is not an error. */
export const removeTree = (path: string): void => {
  rmSync(path, { recursive: true, force: true })
}
