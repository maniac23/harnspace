import { lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import type { AgentId } from '../../shared/agents'
import type { InstallationStatus } from '../../shared/scan'
import { compareBytes } from '../fs/naming'
import type { HomeRoot } from '../paths'
import { treeHash } from '../scan/tree-hash'
import { collectTree, copyTree, removeTree, type TreeEntry } from './copy-tree'
import { createWriteId } from './ids'
import type { WriteOperation } from './journal'
import { pathExists, storedPath } from './paths'
import type { WritePlan } from './plan'

/**
 * `backup-format.md`: a directory per write, a manifest written last, and a
 * byte-for-byte mirror of the paths the write touches. The manifest's presence
 * is the definition of a complete backup, so an in-progress mirror lives under
 * `.tmp-<id>/` and is renamed into place.
 */

export const BACKUP_FORMAT_VERSION = 1

export interface BackupManifest {
  readonly formatVersion: typeof BACKUP_FORMAT_VERSION
  readonly id: string
  readonly createdAt: string
  readonly operation: WriteOperation
  readonly agentId: AgentId
  readonly sourceId: string
  readonly resourceName: string
  /** Home-relative when below home, absolute otherwise. */
  readonly targetPath: string
  readonly targetExisted: boolean
  readonly status: InstallationStatus | 'absent'
  readonly treeHash: string
  readonly fileCount: number
  readonly totalBytes: number
  readonly entries: readonly TreeEntry[]
  /** Restore-only: the managed record the backup was made from (`backup-format.md`). */
  readonly previousRecord?: {
    readonly origin: { readonly kind: 'local-path' | 'git-url'; readonly path: string }
    readonly installedAt: string
    readonly treeHash: string
  }
}

export interface CaptureBackupOptions {
  readonly backupsRoot: string
  readonly home: HomeRoot
  readonly plan: WritePlan
  readonly now?: () => Date
}

const FILES = 'files'
const MANIFEST = 'manifest.json'

/**
 * Copy the target into a new backup. An absent target is backed up as an empty
 * tree so the journal always has an undo (`backup-format.md`), and a symlinked
 * target is backed up as the link it is — never as the directory it points at,
 * which a remove must leave intact.
 */
export const captureBackup = (options: CaptureBackupOptions): BackupManifest => {
  const now = options.now ?? (() => new Date())
  const createdAt = now().toISOString()
  const id = createWriteId('bkp', now().getTime())
  const temporary = join(options.backupsRoot, `.tmp-${id}`)
  const final = join(options.backupsRoot, id)
  const files = join(temporary, FILES)

  mkdirSync(temporary, { recursive: true })

  const isTargetPresent = pathExists(options.plan.targetPath)
  const targetStat = isTargetPresent ? lstatSync(options.plan.targetPath) : null
  // `collectTree` refuses a symlink that leaves its root, and every root link
  // does. The entry is the link itself, so it is named here and the mirror is
  // still `copyTree`, which copies a root link as a link.
  const linkEntry: TreeEntry | null =
    targetStat !== null && targetStat.isSymbolicLink()
      ? {
          path: '',
          type: 'symlink',
          mode: targetStat.mode & 0o7777,
          symlinkTarget: readlinkSync(options.plan.targetPath),
        }
      : null

  let entries: TreeEntry[]
  if (linkEntry !== null) {
    entries = [linkEntry]
  } else {
    mkdirSync(files, { recursive: true })
    entries = isTargetPresent ? collectTree(options.plan.targetPath) : collectTree(files)
  }

  const hash = isTargetPresent ? treeHash(options.plan.targetPath) : treeHash(files)
  if (hash === null) {
    removeTree(temporary)
    throw new Error(`the backup tree could not be hashed: ${options.plan.targetPath}`)
  }

  try {
    if (isTargetPresent) copyTree(options.plan.targetPath, files)

    // The manifest is the definition of a complete backup, so a copy that does
    // not read back as the tree it came from must never get one. This is also
    // the ENOSPC guard: a short copy fails here and the target is untouched.
    if (treeHash(files) !== hash) throw new Error(`the backup did not read back as its source: ${files}`)
  } catch (error) {
    removeTree(temporary)
    throw error
  }

  const filesOnly = entries.filter((entry) => entry.type === 'file')
  const manifest: BackupManifest = {
    formatVersion: BACKUP_FORMAT_VERSION,
    id,
    createdAt,
    operation: options.plan.kind,
    agentId: options.plan.agentId,
    sourceId: options.plan.sourceId,
    resourceName: options.plan.resourceName,
    targetPath: storedPath(options.home, options.plan.targetPath),
    targetExisted: isTargetPresent,
    status: options.plan.targetStatus,
    treeHash: hash,
    fileCount: filesOnly.length,
    totalBytes: filesOnly.reduce((total, entry) => total + (entry.size ?? 0), 0),
    entries,
  }

  writeFileSync(join(temporary, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`)
  renameSync(temporary, final)
  return manifest
}

/** The manifest, or null when it is absent, unparseable or a newer format. */
export const readBackupManifest = (backupsRoot: string, id: string): BackupManifest | null => {
  let text: string
  try {
    text = readFileSync(join(backupsRoot, id, MANIFEST), 'utf8')
  } catch {
    return null
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }

  if (typeof parsed !== 'object' || parsed === null) return null
  const manifest = parsed as Partial<BackupManifest>
  // A reader accepts what it understands and refuses a higher version rather
  // than guessing (`backup-format.md`, Versioning).
  if (typeof manifest.formatVersion !== 'number') return null
  if (manifest.formatVersion < 1 || manifest.formatVersion > BACKUP_FORMAT_VERSION) return null
  if (typeof manifest.id !== 'string' || typeof manifest.targetExisted !== 'boolean') return null
  return manifest as BackupManifest
}

/**
 * Every complete backup under the root, newest first. A `.tmp-` directory is an
 * incomplete copy and is not listed; the manifest's own `createdAt` orders the
 * rest, because a backup's directory name is an id, not a timestamp this reader
 * should parse (`backup-format.md`).
 */
export const listBackups = (backupsRoot: string): BackupManifest[] => {
  let names: string[]
  try {
    names = readdirSync(backupsRoot)
  } catch {
    return []
  }

  return names
    .filter((name) => !name.startsWith('.'))
    .flatMap((name) => {
      const manifest = readBackupManifest(backupsRoot, name)
      return manifest === null ? [] : [manifest]
    })
    .sort((left, right) => compareBytes(right.createdAt, left.createdAt) || compareBytes(right.id, left.id))
}

const RESTORE_STAGE = 'restore'
const REPLACED_STAGE = 'replaced'

/**
 * Put a backup's files back at `targetPath`. The copy lands in a sibling stage
 * first. The target is renamed aside rather than deleted, so a crash between
 * the two renames leaves the old tree recoverable beside the target; the
 * journal is still `swapped`, so the next launch retries the rollback.
 */
export const restoreBackup = (options: {
  readonly backupsRoot: string
  readonly id: string
  readonly targetPath: string
}): void => {
  const manifest = readBackupManifest(options.backupsRoot, options.id)
  if (manifest === null) throw new Error(`the backup cannot be read: ${options.id}`)

  if (!manifest.targetExisted) {
    removeTree(options.targetPath)
    return
  }

  const parent = dirname(options.targetPath)
  const stage = join(parent, `.agent-hub-${RESTORE_STAGE}-${options.id}`)
  const replaced = join(parent, `.agent-hub-${REPLACED_STAGE}-${options.id}`)

  removeTree(stage)
  copyTree(join(options.backupsRoot, options.id, FILES), stage)
  removeTree(replaced)
  if (pathExists(options.targetPath)) renameSync(options.targetPath, replaced)
  renameSync(stage, options.targetPath)
  removeTree(replaced)
}
