import { lstatSync, readlinkSync, statSync } from 'node:fs'
import { dirname } from 'node:path'

import type { AgentId } from '../../shared/agents'
import type { InstallationStatus } from '../../shared/scan'
import { displayHomePath } from '../adapters/home-path'
import { compareBytes } from '../fs/naming'
import { errorCode, messageOf } from '../fs/errors'
import type { HomeRoot } from '../paths'
import { treeHash } from '../scan/tree-hash'
import { backupFilesPath, verifyBackup, type BackupProblem } from './backup'
import { EscapingSymlinkError, collectTree, type TreeEntry } from './copy-tree'
import type { WriteReader } from './journal'
import { pathExists, resolveStoredPath } from './paths'

/**
 * `write-path.md`'s immutable plan. Producing one reads the filesystem only: no
 * staging, no backup, no journal. Execution consumes it unchanged, which is what
 * makes the thing shown in a preview the thing that runs.
 */

export type PlanAction = 'create' | 'replace' | 'delete'

export interface PlanEntry extends TreeEntry {
  readonly action: PlanAction
}

export const CONFLICT_CODES = [
  'target-exists',
  'target-absent',
  'target-outside-home',
  'target-not-directory',
  'target-unreadable',
  'source-absent',
  'source-not-directory',
  'source-unreadable',
  'escaping-symlink',
  'backup-absent',
  'backup-corrupt',
  'backup-unknown-format',
] as const

export type ConflictCode = (typeof CONFLICT_CODES)[number]

export interface WriteConflict {
  readonly code: ConflictCode
  readonly message: string
}

export const WARNING_CODES = ['source-parent-absent', 'restore-recreates-path', 'restore-file-drifted'] as const

export type WarningCode = (typeof WARNING_CODES)[number]

export interface WriteWarning {
  readonly code: WarningCode
  readonly message: string
}

/** A plan with conflicts has no execute step at all (`write-path.md`). */
export class BlockedPlanError extends Error {
  constructor(readonly codes: readonly ConflictCode[]) {
    super(`the plan is blocked: ${codes.join(', ')}`)
    this.name = 'BlockedPlanError'
  }
}

/** Where a resource came from; the managed record stores it (`data.md`). */
export interface PlanOrigin {
  readonly kind: 'local-path' | 'git-url'
  readonly path: string
}

/**
 * What a restore will change, as a preview must be able to say it: the paths
 * the backup has and the target does not, and the paths whose current content
 * differs from the backup (`write-path.md`, Restore).
 */
export interface RestoreDetail {
  readonly targetExisted: boolean
  readonly recreatedPaths: readonly string[]
  readonly driftedFiles: readonly string[]
  /** Bytes the current target occupies, which the undo backup must copy. */
  readonly targetBytes: number
}

export interface WritePlan {
  readonly kind: 'install' | 'remove' | 'restore'
  readonly agentId: AgentId
  readonly sourceId: string
  readonly resourceName: string
  /** Resolved, absolute. */
  readonly targetPath: string
  /**
   * The directory execution copies from. Absent for a remove, which deletes the
   * target; a restore names the verified backup's `files/` directory.
   */
  readonly sourcePath?: string
  readonly entries: readonly PlanEntry[]
  readonly fileCount: number
  readonly totalBytes: number
  readonly targetStatus: InstallationStatus | 'absent'
  readonly otherReaders: readonly WriteReader[]
  readonly conflicts: readonly WriteConflict[]
  readonly warnings: readonly WriteWarning[]
  readonly expectedSourceHash?: string
  readonly expectedTargetHash?: string
  readonly backupId?: string
  readonly origin?: PlanOrigin
  /** Restore only: what the backup adds back and what it overwrites. */
  readonly restore?: RestoreDetail
}

interface PlanBase {
  readonly kind: WritePlan['kind']
  readonly agentId: AgentId
  readonly sourceId: string
  readonly resourceName: string
  readonly targetPath: string
  readonly sourcePath?: string
  readonly targetStatus: InstallationStatus | 'absent'
  readonly otherReaders: readonly WriteReader[]
  readonly warnings: readonly WriteWarning[]
}

const blocked = (base: PlanBase, conflict: WriteConflict): WritePlan => ({
  ...base,
  entries: [],
  fileCount: 0,
  totalBytes: 0,
  conflicts: [conflict],
})

const unreadable = (sourcePath: string, error: unknown): WriteConflict => {
  if (error instanceof EscapingSymlinkError) {
    return { code: 'escaping-symlink', message: error.message }
  }
  const code = errorCode(error)
  if (code === 'ENOENT') return { code: 'source-absent', message: `the source is gone: ${sourcePath}` }
  return { code: 'source-unreadable', message: messageOf(error) }
}

const targetUnreadable = (targetPath: string, error: unknown): WriteConflict => {
  if (error instanceof EscapingSymlinkError) {
    return { code: 'escaping-symlink', message: error.message }
  }
  const code = errorCode(error)
  if (code === 'ENOENT') return { code: 'target-absent', message: `the target is gone: ${targetPath}` }
  return { code: 'target-unreadable', message: messageOf(error) }
}

const originPath = (home: HomeRoot, absolute: string): string =>
  home.isWithin(absolute) ? displayHomePath(home, absolute) : absolute

export interface InstallPlanOptions {
  readonly home: HomeRoot
  readonly agentId: AgentId
  readonly sourceId: string
  readonly resourceName: string
  /** Resolved absolute path of the directory to copy. */
  readonly sourcePath: string
  /** Resolved absolute install target. */
  readonly targetPath: string
  readonly targetStatus: InstallationStatus | 'absent'
  readonly otherReaders?: readonly WriteReader[]
}

/**
 * An absent source directory — an agent's native skill source that the user
 * has never written to — is where the target will be created, not a reason to
 * refuse. `write-path.md` names the warning; the previews repeat it.
 */
const sourceParentWarnings = (targetPath: string): WriteWarning[] => {
  const parent = dirname(targetPath)
  if (pathExists(parent)) return []
  return [
    {
      code: 'source-parent-absent',
      message: `the agent's skill source does not exist and will be created: ${parent}`,
    },
  ]
}

export const planInstall = (options: InstallPlanOptions): WritePlan => {
  const base: PlanBase = {
    kind: 'install',
    agentId: options.agentId,
    sourceId: options.sourceId,
    resourceName: options.resourceName,
    targetPath: options.targetPath,
    sourcePath: options.sourcePath,
    targetStatus: options.targetStatus,
    otherReaders: options.otherReaders ?? [],
    warnings: [],
  }

  if (!options.home.isWithin(options.targetPath)) {
    return blocked(base, {
      code: 'target-outside-home',
      message: `an install target must be below the home root: ${options.targetPath}`,
    })
  }

  if (pathExists(options.targetPath)) {
    return blocked(base, {
      code: 'target-exists',
      message: `the target already exists: ${options.targetPath}`,
    })
  }

  let entries: TreeEntry[]
  try {
    if (!statSync(options.sourcePath).isDirectory()) {
      return blocked(base, {
        code: 'source-not-directory',
        message: `an install copies a directory: ${options.sourcePath}`,
      })
    }
    entries = collectTree(options.sourcePath)
  } catch (error) {
    return blocked(base, unreadable(options.sourcePath, error))
  }

  const hash = treeHash(options.sourcePath)
  if (hash === null) {
    return blocked(base, {
      code: 'source-unreadable',
      message: `the source tree could not be hashed: ${options.sourcePath}`,
    })
  }

  const files = entries.filter((entry) => entry.type === 'file')

  return {
    ...base,
    entries: entries.map((entry) => ({ ...entry, action: 'create' as const })),
    fileCount: files.length,
    totalBytes: files.reduce((total, entry) => total + (entry.size ?? 0), 0),
    conflicts: [],
    warnings: sourceParentWarnings(options.targetPath),
    expectedSourceHash: hash,
    origin: { kind: 'local-path', path: originPath(options.home, options.sourcePath) },
  }
}

export interface RemovePlanOptions {
  readonly home: HomeRoot
  readonly agentId: AgentId
  readonly sourceId: string
  readonly resourceName: string
  readonly targetPath: string
  /** As of the last scan; `absent` when that scan never listed the path. */
  readonly targetStatus: InstallationStatus | 'absent'
  /**
   * Every other (agent, source) pair that reads the same path. Required: a
   * remove that forgets to look must not journal "nobody else reads this".
   */
  readonly otherReaders: readonly WriteReader[]
}

/**
 * A remove names the tree it will delete and the hash that tree must still have
 * when the rename happens. A symlinked Installation is named by the link alone:
 * its referent is read, hashed and copied like a directory's, but the write
 * deletes the link and never what it points at. A flat-file target is a
 * different sequence and is deferred, so it is named as a conflict.
 */
export const planRemove = (options: RemovePlanOptions): WritePlan => {
  const base: PlanBase = {
    kind: 'remove',
    agentId: options.agentId,
    sourceId: options.sourceId,
    resourceName: options.resourceName,
    targetPath: options.targetPath,
    targetStatus: options.targetStatus,
    otherReaders: options.otherReaders,
    warnings: [],
  }

  if (!options.home.isWithin(options.targetPath)) {
    return blocked(base, {
      code: 'target-outside-home',
      message: `a remove target must be below the home root: ${options.targetPath}`,
    })
  }

  if (!pathExists(options.targetPath)) {
    return blocked(base, { code: 'target-absent', message: `the target is gone: ${options.targetPath}` })
  }

  const target = lstatSync(options.targetPath)

  if (target.isSymbolicLink()) {
    const hash = treeHash(options.targetPath)
    if (hash === null) {
      return blocked(base, {
        code: 'target-unreadable',
        message: `the symlinked installation could not be hashed: ${options.targetPath}`,
      })
    }

    // One entry at the root: the link's text, never its referent. The executor
    // renames the link aside and sweeps it, so the target directory survives.
    return {
      ...base,
      entries: [
        {
          path: '',
          type: 'symlink',
          mode: target.mode & 0o7777,
          symlinkTarget: readlinkSync(options.targetPath),
          action: 'delete',
        },
      ],
      fileCount: 0,
      totalBytes: 0,
      conflicts: [],
      expectedTargetHash: hash,
    }
  }

  if (!statSync(options.targetPath).isDirectory()) {
    return blocked(base, {
      code: 'target-not-directory',
      message: `a flat-file installation needs its own removal sequence: ${options.targetPath}`,
    })
  }

  let entries: TreeEntry[]
  try {
    entries = collectTree(options.targetPath)
  } catch (error) {
    return blocked(base, targetUnreadable(options.targetPath, error))
  }

  const hash = treeHash(options.targetPath)
  if (hash === null) {
    return blocked(base, {
      code: 'target-unreadable',
      message: `the target tree could not be hashed: ${options.targetPath}`,
    })
  }

  const files = entries.filter((entry) => entry.type === 'file')

  return {
    ...base,
    entries: entries.map((entry) => ({ ...entry, action: 'delete' as const })),
    fileCount: files.length,
    totalBytes: files.reduce((total, entry) => total + (entry.size ?? 0), 0),
    conflicts: [],
    expectedTargetHash: hash,
  }
}

/** Only an unusable backup has no Installation identity to plan against. */
export interface RestorePlanOptions {
  readonly home: HomeRoot
  readonly backupsRoot: string
  readonly backupId: string
  /** As of the last scan, for the Installation the backup names. */
  readonly targetStatus: InstallationStatus | 'absent'
  readonly otherReaders?: readonly WriteReader[]
}

export type RestorePlan =
  | { readonly kind: 'plan'; readonly plan: WritePlan }
  | { readonly kind: 'unusable'; readonly conflicts: readonly WriteConflict[] }

export const conflictForBackupProblem = (problem: BackupProblem, message: string): WriteConflict => ({
  code:
    problem === 'manifest-absent'
      ? 'backup-absent'
      : problem === 'format-unknown'
        ? 'backup-unknown-format'
        : 'backup-corrupt',
  message,
})

const currentEntriesOf = (targetPath: string): TreeEntry[] | null => {
  if (!pathExists(targetPath)) return []

  try {
    const stat = lstatSync(targetPath)
    if (stat.isSymbolicLink()) {
      return [{ path: '', type: 'symlink', mode: stat.mode & 0o7777, symlinkTarget: readlinkSync(targetPath) }]
    }
    if (!stat.isDirectory()) return null
    return collectTree(targetPath)
  } catch {
    return null
  }
}

const compareTrees = (
  backupEntries: readonly TreeEntry[],
  currentEntries: readonly TreeEntry[],
): { readonly recreated: readonly string[]; readonly drifted: readonly string[] } => {
  const currentByPath = new Map(currentEntries.map((entry) => [entry.path, entry]))
  const backupPaths = new Set(backupEntries.map((entry) => entry.path))
  const recreated = new Set<string>()
  const drifted = new Set<string>()

  for (const entry of backupEntries) {
    // The root is the target itself; only a root symlink has a shape worth
    // naming, because a directory root always exists once anything is restored.
    if (entry.path === '' && entry.type !== 'symlink') continue

    const current = currentByPath.get(entry.path)
    if (current === undefined) {
      recreated.add(entry.path)
      continue
    }
    if (current.type !== entry.type) {
      drifted.add(entry.path)
      continue
    }
    if (entry.type === 'file' && current.hash !== entry.hash) drifted.add(entry.path)
    if (entry.type === 'symlink' && current.symlinkTarget !== entry.symlinkTarget) drifted.add(entry.path)
  }

  // A file the backup never held is undone by the rename that replaces the
  // tree, so the preview names it too rather than letting it disappear silently.
  for (const entry of currentEntries) {
    if (entry.path === '' || backupPaths.has(entry.path)) continue
    drifted.add(entry.path)
  }

  return {
    recreated: [...recreated].sort(compareBytes),
    drifted: [...drifted].sort(compareBytes),
  }
}

const nameOf = (path: string): string => (path === '' ? 'the target itself' : path)

const restoreWarnings = (recreated: readonly string[], drifted: readonly string[]): WriteWarning[] => [
  ...recreated.map((path) => ({
    code: 'restore-recreates-path' as const,
    message: `the restore recreates ${nameOf(path)}`,
  })),
  ...drifted.map((path) => ({
    code: 'restore-file-drifted' as const,
    message: `the restore replaces ${nameOf(path)}, which differs from the backup`,
  })),
]

/**
 * A restore is an install whose source is a verified backup, plus a backup of
 * what it replaces (`write-path.md`). Verification happens here, before any
 * target is read for a plan, and again at execution: a corrupt or newer-format
 * backup has no plan at all.
 */
export const planRestore = (options: RestorePlanOptions): RestorePlan => {
  const verification = verifyBackup(options.backupsRoot, options.backupId)
  if (!verification.isUsable) {
    return {
      kind: 'unusable',
      conflicts: [conflictForBackupProblem(verification.problem, verification.message)],
    }
  }

  const { manifest } = verification
  const targetPath = resolveStoredPath(options.home, manifest.targetPath)
  const base: PlanBase = {
    kind: 'restore',
    agentId: manifest.agentId,
    sourceId: manifest.sourceId,
    resourceName: manifest.resourceName,
    targetPath,
    sourcePath: backupFilesPath(options.backupsRoot, options.backupId),
    targetStatus: options.targetStatus,
    otherReaders: options.otherReaders ?? [],
    warnings: [],
  }

  if (!options.home.isWithin(targetPath)) {
    return {
      kind: 'plan',
      plan: blocked(base, {
        code: 'target-outside-home',
        message: `a restore target must be below the home root: ${targetPath}`,
      }),
    }
  }

  const currentEntries = currentEntriesOf(targetPath)
  if (currentEntries === null) {
    return {
      kind: 'plan',
      plan: blocked(base, {
        code: 'target-unreadable',
        message: `the restore target cannot be read: ${targetPath}`,
      }),
    }
  }

  const isTargetPresent = pathExists(targetPath)
  const targetHash = isTargetPresent ? treeHash(targetPath) : null
  if (isTargetPresent && targetHash === null) {
    return {
      kind: 'plan',
      plan: blocked(base, {
        code: 'target-unreadable',
        message: `the restore target could not be hashed: ${targetPath}`,
      }),
    }
  }

  const { recreated, drifted } = compareTrees(manifest.entries, currentEntries)
  const warnings = restoreWarnings(recreated, drifted)
  const targetFiles = currentEntries.filter((entry) => entry.type === 'file')
  const targetBytes = targetFiles.reduce((total, entry) => total + (entry.size ?? 0), 0)

  // A backup of an absent target is the undo of a create: restoring it removes
  // whatever is there now, so the plan names those deletions instead of copies.
  if (!manifest.targetExisted) {
    return {
      kind: 'plan',
      plan: {
        ...base,
        entries: currentEntries.map((entry) => ({ ...entry, action: 'delete' as const })),
        fileCount: targetFiles.length,
        totalBytes: targetBytes,
        conflicts: [],
        warnings,
        expectedSourceHash: manifest.treeHash,
        ...(targetHash === null ? {} : { expectedTargetHash: targetHash }),
        backupId: options.backupId,
        restore: {
          targetExisted: false,
          recreatedPaths: recreated,
          driftedFiles: drifted,
          targetBytes,
        },
      },
    }
  }

  const currentPaths = new Set(currentEntries.map((entry) => entry.path))

  return {
    kind: 'plan',
    plan: {
      ...base,
      entries: manifest.entries.map((entry) => ({
        ...entry,
        action: currentPaths.has(entry.path) ? ('replace' as const) : ('create' as const),
      })),
      fileCount: manifest.fileCount,
      totalBytes: manifest.totalBytes,
      conflicts: [],
      warnings,
      expectedSourceHash: manifest.treeHash,
      ...(targetHash === null ? {} : { expectedTargetHash: targetHash }),
      backupId: options.backupId,
      restore: {
        targetExisted: true,
        recreatedPaths: recreated,
        driftedFiles: drifted,
        targetBytes,
      },
    },
  }
}
