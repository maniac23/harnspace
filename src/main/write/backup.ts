import { createHash } from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, sep } from 'node:path'

import { AGENT_IDS, type AgentId } from '../../shared/agents'
import {
  BACKUP_LAYOUTS,
  BACKUP_PHASES,
  type BackupLayout,
  type BackupPhase,
  type BackupSummary,
} from '../../shared/backups'
import { INSTALLATION_STATUSES, type InstallationStatus } from '../../shared/scan'
import { compareBytes } from '../fs/naming'
import type { HomeRoot } from '../paths'
import { treeHash } from '../scan/tree-hash'
import { collectTree, copyTree, removeTree, type TreeEntry } from './copy-tree'
import { createWriteId } from './ids'
import { WRITE_OPERATIONS, type WriteOperation } from './journal'
import { pathExists, storedPath } from './paths'
import type { WritePlan } from './plan'

/**
 * `backup-format.md`: a directory per write, a manifest written last, and a
 * byte-for-byte mirror of the paths the write touches. The manifest's presence
 * is the definition of a complete backup, so an in-progress mirror lives under
 * `.tmp-<id>/` and is renamed into place.
 */

export const BACKUP_FORMAT_VERSION = 2

/** A manifest written before the phase existed reads as a pre-write copy. */
const DEFAULT_PHASE: BackupPhase = 'before'

/** A format-1 manifest predates the layout marker, so its `files/` is a tree. */
const DEFAULT_LAYOUT: BackupLayout = 'tree'

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (values as readonly string[]).includes(value)

const isBackupPhase = (value: unknown): value is BackupPhase => isOneOf(BACKUP_PHASES, value)

const isBackupLayout = (value: unknown): value is BackupLayout => isOneOf(BACKUP_LAYOUTS, value)

export interface RestorableRecord {
  readonly origin: { readonly kind: 'local-path' | 'git-url'; readonly path: string }
  readonly installedAt: string
  readonly treeHash: string
}

/** The manifest versions this build can read; a newer one is unknown. */
export type BackupFormatVersion = 1 | typeof BACKUP_FORMAT_VERSION

export interface BackupManifest {
  readonly formatVersion: BackupFormatVersion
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
  /**
   * What `files/` holds: a mirrored tree, or one flat file. A flat backup's
   * `files` is a regular file, never a directory (`backup-format.md`).
   */
  readonly layout: BackupLayout
  readonly treeHash: string
  readonly fileCount: number
  readonly totalBytes: number
  readonly entries: readonly TreeEntry[]
  /**
   * Which side of the write the entries describe. An install's `after` backup
   * is the Managed state; a remove's or restore's `before` backup is what it
   * replaced.
   */
  readonly phase: BackupPhase
  /**
   * The managed record the backup restores: a remove or restore captures the
   * record it displaces, and an install captures the record it creates.
   */
  readonly previousRecord?: RestorableRecord
}

export interface CaptureBackupOptions {
  readonly backupsRoot: string
  readonly home: HomeRoot
  readonly plan: WritePlan
  /**
   * The tree to mirror. A remove or restore copies the target; an install
   * passes its source, because the state it is about to create is the state a
   * later restore must reproduce.
   */
  readonly copyFrom?: string
  /** `after` for an install; a remove or restore is `before`. */
  readonly phase?: BackupPhase
  /**
   * The managed record the backed-up paths restore, when they have one. A
   * remove or restore writes the record it displaces; an install writes the
   * record it creates (`backup-format.md`).
   */
  readonly previousRecord?: RestorableRecord
  readonly now?: () => Date
}

const FILES = 'files'
const MANIFEST = 'manifest.json'

/** The mirrored tree below a backup's directory; what a restore copies. */
export const backupFilesPath = (backupsRoot: string, id: string): string => join(backupsRoot, id, FILES)

/**
 * Copy a tree into a new backup. A remove or restore mirrors the target it
 * replaces; an install mirrors the source it writes, so the Managed state is
 * the tree a later restore puts back. An absent target is still backed up as
 * an empty tree when nothing else is named, so the journal always has an undo
 * (`backup-format.md`), and a symlinked target is backed up as the link it is —
 * never as the directory it points at, which a remove must leave intact.
 */
export const captureBackup = (options: CaptureBackupOptions): BackupManifest => {
  const now = options.now ?? (() => new Date())
  const createdAt = now().toISOString()
  const id = createWriteId('bkp', now().getTime())
  const temporary = join(options.backupsRoot, `.tmp-${id}`)
  const final = join(options.backupsRoot, id)
  const files = join(temporary, FILES)
  const copyFrom = options.copyFrom ?? options.plan.targetPath
  const phase = options.phase ?? DEFAULT_PHASE

  mkdirSync(temporary, { recursive: true })

  const isTargetPresent = pathExists(options.plan.targetPath)
  const isSourcePresent = pathExists(copyFrom)
  const sourceStat = isSourcePresent ? lstatSync(copyFrom) : null
  // A flat skill is one regular file. Its `files/` path is that file itself,
  // so it can never be mistaken for an empty tree; the manifest marker says
  // which shape a reader may expect (`backup-format.md`).
  const isFlat = sourceStat !== null && sourceStat.isFile()
  const layout: BackupLayout = isFlat ? 'file' : 'tree'
  // `collectTree` refuses a symlink that leaves its root, and every root link
  // does. The entry is the link itself, so it is named here and the mirror is
  // still `copyTree`, which copies a root link as a link.
  const linkEntry: TreeEntry | null =
    sourceStat !== null && sourceStat.isSymbolicLink()
      ? {
          path: '',
          type: 'symlink',
          mode: sourceStat.mode & 0o7777,
          symlinkTarget: readlinkSync(copyFrom),
        }
      : null

  let entries: TreeEntry[]
  if (linkEntry !== null) {
    entries = [linkEntry]
  } else if (isFlat) {
    entries = collectTree(copyFrom)
  } else {
    mkdirSync(files, { recursive: true })
    entries = isSourcePresent ? collectTree(copyFrom) : collectTree(files)
  }

  const hash = isSourcePresent ? treeHash(copyFrom) : treeHash(files)
  if (hash === null) {
    removeTree(temporary)
    throw new Error(`the backup tree could not be hashed: ${copyFrom}`)
  }

  try {
    if (isSourcePresent) copyTree(copyFrom, files)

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
    status: phase === 'after' ? 'managed' : options.plan.targetStatus,
    layout,
    treeHash: hash,
    fileCount: filesOnly.length,
    totalBytes: filesOnly.reduce((total, entry) => total + (entry.size ?? 0), 0),
    entries,
    phase,
    ...(options.previousRecord === undefined ? {} : { previousRecord: options.previousRecord }),
  }

  writeFileSync(join(temporary, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`)
  renameSync(temporary, final)
  return manifest
}

export const BACKUP_PROBLEMS = [
  'manifest-absent',
  'manifest-unreadable',
  'format-unknown',
  'entry-absent',
  'entry-mismatch',
  'hash-mismatch',
  'tree-mismatch',
] as const

export type BackupProblem = (typeof BACKUP_PROBLEMS)[number]

/**
 * `backup-format.md`'s three levels, in order: the manifest parses and is a
 * format this reader understands; every entry exists with its declared type and
 * size; every file's hash and the recomputed tree hash match. Any failure makes
 * the backup unusable, and no restore is attempted from one. A later-level
 * failure still carries the parsed manifest, so a preview can name the
 * Installation it would have restored.
 */
export type BackupVerification =
  | { readonly isUsable: true; readonly manifest: BackupManifest }
  | {
      readonly isUsable: false
      readonly problem: BackupProblem
      readonly message: string
      /** Present when the manifest parsed and a later level failed. */
      readonly manifest?: BackupManifest
    }

type ManifestParse =
  | { readonly isOk: true; readonly manifest: BackupManifest }
  | { readonly isOk: false; readonly problem: BackupProblem; readonly message: string }

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const isTreeEntry = (value: unknown): value is TreeEntry => {
  if (!isObject(value)) return false
  if (typeof value.path !== 'string' || typeof value.mode !== 'number') return false
  if (value.type === 'dir') return true
  if (value.type === 'file') return typeof value.size === 'number' && typeof value.hash === 'string'
  if (value.type === 'symlink') return typeof value.symlinkTarget === 'string'
  return false
}

const isRestorableRecord = (value: unknown): value is RestorableRecord => {
  if (!isObject(value) || !isObject(value.origin)) return false
  const { origin } = value
  return (
    (origin.kind === 'local-path' || origin.kind === 'git-url') &&
    typeof origin.path === 'string' &&
    typeof value.installedAt === 'string' &&
    typeof value.treeHash === 'string'
  )
}

const unreadable = (message: string): ManifestParse => ({ isOk: false, problem: 'manifest-unreadable', message })

const parseManifest = (text: string, id: string): ManifestParse => {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return unreadable(`the backup manifest is not JSON: ${id}`)
  }

  if (!isObject(parsed)) return unreadable(`the backup manifest is not an object: ${id}`)

  // A reader accepts what it understands and refuses a higher version rather
  // than guessing (`backup-format.md`, Versioning).
  const version = parsed.formatVersion
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return unreadable(`the backup manifest has no usable format version: ${id}`)
  }
  if (version > BACKUP_FORMAT_VERSION) {
    return {
      isOk: false,
      problem: 'format-unknown',
      message: `backup format ${version} is newer than this app understands (${BACKUP_FORMAT_VERSION})`,
    }
  }

  // Format 1 predates the layout marker, and its `files/` is always a tree. A
  // version-2 manifest says which shape it wrote; a reader that guessed would
  // turn a flat backup into an empty directory (`backup-format.md`).
  const layout: BackupLayout | null =
    version === 1 ? DEFAULT_LAYOUT : isBackupLayout(parsed.layout) ? parsed.layout : null
  if (layout === null) return unreadable(`the manifest has no usable layout: ${id}`)

  if (parsed.id !== id) return unreadable(`the manifest names a different backup: ${id}`)
  if (typeof parsed.createdAt !== 'string') return unreadable(`the manifest has no createdAt: ${id}`)
  if (!WRITE_OPERATIONS.includes(parsed.operation as WriteOperation)) {
    return unreadable(`the manifest has an unknown operation: ${id}`)
  }
  if (typeof parsed.agentId !== 'string' || !(AGENT_IDS as readonly string[]).includes(parsed.agentId)) {
    return unreadable(`the manifest names an unknown agent: ${id}`)
  }
  if (typeof parsed.sourceId !== 'string' || typeof parsed.resourceName !== 'string') {
    return unreadable(`the manifest has no Installation identity: ${id}`)
  }
  if (typeof parsed.targetPath !== 'string' || typeof parsed.targetExisted !== 'boolean') {
    return unreadable(`the manifest has no target: ${id}`)
  }
  if (
    parsed.status !== 'absent' &&
    (typeof parsed.status !== 'string' || !(INSTALLATION_STATUSES as readonly string[]).includes(parsed.status))
  ) {
    return unreadable(`the manifest has an unknown status: ${id}`)
  }
  if (typeof parsed.treeHash !== 'string' || parsed.treeHash.length === 0) {
    return unreadable(`the manifest has no tree hash: ${id}`)
  }
  if (typeof parsed.fileCount !== 'number' || typeof parsed.totalBytes !== 'number') {
    return unreadable(`the manifest has no file totals: ${id}`)
  }

  const { entries } = parsed
  if (!Array.isArray(entries) || entries.length === 0 || !entries.every(isTreeEntry)) {
    return unreadable(`the manifest has no usable entries: ${id}`)
  }
  const root = (entries as TreeEntry[]).find((entry) => entry.path === '')
  if (root === undefined) return unreadable(`the manifest does not name its tree root: ${id}`)

  // The layout and the root entry must agree, so a flat backup is one file at
  // `""` and a tree backup is a directory or symlink root. Anything else is a
  // manifest this reader cannot interpret, not one it silently repairs.
  if (layout === 'file') {
    if (entries.length !== 1 || root.type !== 'file') {
      return unreadable(`a flat backup must hold exactly one file: ${id}`)
    }
  } else if (root.type === 'file') {
    return unreadable(`a tree backup cannot have a file at its root: ${id}`)
  }

  if (parsed.previousRecord !== undefined && !isRestorableRecord(parsed.previousRecord)) {
    return unreadable(`the manifest has an unusable previous record: ${id}`)
  }

  // The phase was added after format 1 shipped, so an older manifest has none
  // and reads as a pre-write copy. An after phase is an install's record
  // source and cannot restore identity without it.
  const phase = parsed.phase === undefined ? DEFAULT_PHASE : parsed.phase
  if (!isBackupPhase(phase)) {
    return unreadable(`the manifest has an unknown phase: ${id}`)
  }
  if (phase === 'after') {
    if (parsed.operation !== 'install') return unreadable(`an after phase is not an install: ${id}`)
    if (parsed.previousRecord === undefined) return unreadable(`an after phase has no record: ${id}`)
  }

  return { isOk: true, manifest: { ...(parsed as unknown as BackupManifest), phase, layout } }
}

/** The manifest, or null when it is absent, unparseable or a newer format. */
export const readBackupManifest = (backupsRoot: string, id: string): BackupManifest | null => {
  const parsed = readManifest(backupsRoot, id)
  return parsed.isOk ? parsed.manifest : null
}

/**
 * The manifest reader shared by the list and the verifier. It reads only level
 * one (`backup-format.md`), which is what `usable` means: the manifest parses
 * and its format version is understood.
 */
const readManifest = (backupsRoot: string, id: string): ManifestParse => {
  let text: string
  try {
    text = readFileSync(join(backupsRoot, id, MANIFEST), 'utf8')
  } catch {
    return {
      isOk: false,
      problem: 'manifest-absent',
      message: `the backup has no manifest: ${id}`,
    }
  }
  return parseManifest(text, id)
}

/**
 * Every backup the Backups screen lists, newest first, including one whose
 * manifest cannot be read: an unreadable backup is shown as unusable rather
 * than hidden, because a backup the user cannot see is one they cannot delete
 * (`backup-format.md`, Reading a backup).
 *
 * A directory without a readable manifest carries its id and nothing else; a
 * usable one is the manifest minus its file entries and previous record
 * (`ipc.md`).
 */
export const listBackupSummaries = (backupsRoot: string): BackupSummary[] => {
  let names: string[]
  try {
    names = readdirSync(backupsRoot)
  } catch {
    return []
  }

  return (
    names
      .filter((name) => !name.startsWith('.'))
      // The id is time-sortable, and an unusable backup has no `createdAt` to
      // order by (`backup-format.md`).
      .sort((left, right) => compareBytes(right, left))
      .map((name): BackupSummary => {
        const parsed = readManifest(backupsRoot, name)
        if (!parsed.isOk) return { id: name, usable: false }

        const { manifest } = parsed
        return {
          id: name,
          usable: true,
          createdAt: manifest.createdAt,
          operation: manifest.operation,
          agentId: manifest.agentId,
          sourceId: manifest.sourceId,
          resourceName: manifest.resourceName,
          targetPath: manifest.targetPath,
          targetExisted: manifest.targetExisted,
          phase: manifest.phase,
          layout: manifest.layout,
          status: manifest.status,
          fileCount: manifest.fileCount,
          totalBytes: manifest.totalBytes,
        }
      })
  )
}

const within = (root: string, candidate: string): boolean => candidate === root || candidate.startsWith(`${root}${sep}`)

/**
 * A backup id resolves to its directory, or null when there is nothing there
 * to act on: a `.tmp-` copy, a path that climbed out of the root, or an entry
 * that is not a directory. One check, so delete, preview and Reveal cannot
 * disagree about what a backup is.
 */
export const resolveBackupDirectory = (backupsRoot: string, id: string): string | null => {
  if (id.length === 0 || id.startsWith('.') || id.includes('/') || id.includes('\\')) return null
  const path = join(backupsRoot, id)
  try {
    return statSync(path).isDirectory() ? path : null
  } catch {
    return null
  }
}

const hashOf = (absolute: string): string =>
  `sha256:${createHash('sha256').update(readFileSync(absolute)).digest('hex')}`

const unusable = (problem: BackupProblem, message: string, manifest?: BackupManifest): BackupVerification => ({
  isUsable: false,
  problem,
  message,
  ...(manifest === undefined ? {} : { manifest }),
})

/** Read a backup at all three levels; a restore starts only after this passes. */
export const verifyBackup = (backupsRoot: string, id: string): BackupVerification => {
  let text: string
  try {
    text = readFileSync(join(backupsRoot, id, MANIFEST), 'utf8')
  } catch {
    return unusable('manifest-absent', `the backup has no manifest: ${id}`)
  }

  const parsed = parseManifest(text, id)
  if (!parsed.isOk) return unusable(parsed.problem, parsed.message)
  const manifest = parsed.manifest
  const files = backupFilesPath(backupsRoot, id)

  // Level two: every entry exists with the type and size the manifest declares.
  for (const entry of manifest.entries) {
    const absolute = entry.path === '' ? files : join(files, entry.path)
    if (!within(files, absolute)) {
      return unusable('entry-mismatch', `the manifest entry escapes the backup: ${entry.path}`, manifest)
    }

    let stat: ReturnType<typeof lstatSync>
    try {
      stat = lstatSync(absolute)
    } catch {
      return unusable('entry-absent', `the backup is missing ${entry.path === '' ? 'its root' : entry.path}`, manifest)
    }

    if (entry.type === 'dir' && !stat.isDirectory()) {
      return unusable('entry-mismatch', `the backup entry is not a directory: ${entry.path}`, manifest)
    }
    if (entry.type === 'file') {
      if (!stat.isFile() || stat.size !== entry.size) {
        return unusable('entry-mismatch', `the backup entry has the wrong type or size: ${entry.path}`, manifest)
      }
    }
    if (entry.type === 'symlink') {
      if (!stat.isSymbolicLink() || readlinkSync(absolute) !== entry.symlinkTarget) {
        return unusable('entry-mismatch', `the backup entry is not the recorded symlink: ${entry.path}`, manifest)
      }
    }
  }

  // Level three: every file's bytes and the canonical tree as a whole.
  for (const entry of manifest.entries) {
    if (entry.type !== 'file') continue
    const absolute = entry.path === '' ? files : join(files, entry.path)
    let hash: string
    try {
      hash = hashOf(absolute)
    } catch {
      return unusable('hash-mismatch', `the backup file cannot be read: ${entry.path}`, manifest)
    }
    if (hash !== entry.hash) {
      return unusable('hash-mismatch', `the backup file has changed since it was written: ${entry.path}`, manifest)
    }
  }

  if (treeHash(files) !== manifest.treeHash) {
    return unusable('tree-mismatch', `the backup tree does not match its manifest: ${id}`, manifest)
  }

  return { isUsable: true, manifest }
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
 * Whether a user restore writes a tree rather than removing the target.
 * Rollback is different by design: it returns to the pre-write state, which for
 * an install is absence even though its `after` backup holds the files.
 */
export const isBackupWritingTarget = (manifest: Pick<BackupManifest, 'targetExisted' | 'phase'>): boolean =>
  manifest.targetExisted || manifest.phase === 'after'

/**
 * Roll a write back to the state its backup describes. An absent-target backup
 * removes the target; otherwise the copy lands in a sibling stage first. The
 * target is renamed aside rather than deleted, so a crash between the two
 * renames leaves the old tree recoverable beside the target; the journal is
 * still `swapped`, so the next launch retries the rollback.
 */
export const rollbackFromBackup = (options: {
  readonly backupsRoot: string
  readonly id: string
  readonly targetPath: string
}): void => {
  const verification = verifyBackup(options.backupsRoot, options.id)
  if (!verification.isUsable) {
    throw new Error(`the backup cannot be used: ${options.id} (${verification.problem})`)
  }
  const { manifest } = verification

  if (!manifest.targetExisted) {
    removeTree(options.targetPath)
    return
  }

  const parent = dirname(options.targetPath)
  const stage = join(parent, `.agent-hub-${RESTORE_STAGE}-${options.id}`)
  const replaced = join(parent, `.agent-hub-${REPLACED_STAGE}-${options.id}`)

  removeTree(stage)
  copyTree(backupFilesPath(options.backupsRoot, options.id), stage)
  removeTree(replaced)
  if (pathExists(options.targetPath)) renameSync(options.targetPath, replaced)
  renameSync(stage, options.targetPath)
  removeTree(replaced)
}
