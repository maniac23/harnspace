import { lstatSync, readlinkSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative } from 'node:path'

import { AGENT_SHORT_NAMES, type AgentId } from '../../shared/agents'
import type { InstallationStatus } from '../../shared/scan'
import {
  CONFLICT_CODES,
  restoreOutcome,
  WARNING_CODES,
  type ConflictCode,
  type PlanEntry,
  type PlanOrigin,
  type RestoreDetail,
  type WriteConflict,
  type WritePlan,
  type WriteReader,
  type WriteWarning,
} from '../../shared/write'
import { displayHomePath } from '../adapters/home-path'
import { readTextFile } from '../adapters/read-text'
import { SKILL_RULES } from '../adapters/skill-rules'
import { inspectSkillManifest, SKILL_MANIFEST, type ManifestProblem } from '../adapters/skill-source'
import { compareBytes } from '../fs/naming'
import { errorCode, messageOf } from '../fs/errors'
import type { HomeRoot } from '../paths'
import { DEFAULT_CAPS, type Caps } from '../scan/caps'
import { treeHash } from '../scan/tree-hash'
import { backupFilesPath, isBackupWritingTarget, verifyBackup, type BackupProblem } from './backup'
import { EscapingSymlinkError, collectTree, type TreeEntry } from './copy-tree'
import { pathExists, resolveStoredPath } from './paths'

/**
 * `write-path.md`'s immutable plan. Producing one reads the filesystem only: no
 * staging, no backup, no journal. Execution consumes it unchanged, which is what
 * makes the thing shown in a preview the thing that runs.
 *
 * The value and its closed unions live in `shared/write.ts`, because the plan
 * crosses the bridge; the functions that build one stay here.
 */

export { CONFLICT_CODES, WARNING_CODES }
export type { ConflictCode, PlanEntry, PlanOrigin, RestoreDetail, WriteConflict, WritePlan, WriteReader, WriteWarning }

/** A plan with conflicts has no execute step at all (`write-path.md`). */
export class BlockedPlanError extends Error {
  constructor(readonly codes: readonly ConflictCode[]) {
    super(`the plan is blocked: ${codes.join(', ')}`)
    this.name = 'BlockedPlanError'
  }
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

/**
 * A manifest failure as the sheet's reason. The target agent and the rule it
 * applies are named here, so "invalid skill" never reaches the log or a test
 * without saying which agent would reject the source.
 */
const invalidSource = (agentId: AgentId, problem: ManifestProblem): WriteConflict => {
  const agent = AGENT_SHORT_NAMES[agentId]
  switch (problem.code) {
    case 'missing-manifest':
      return { code: 'source-invalid', message: `${agent} needs a readable SKILL.md in the folder.` }
    case 'missing-required-field':
      return {
        code: 'source-invalid',
        message: `${agent} requires a ${problem.field ?? 'frontmatter field'} in SKILL.md frontmatter.`,
      }
    case 'name-mismatch':
      return { code: 'source-invalid', message: `${agent} requires an acceptable name: ${problem.message}.` }
    case 'parse-error':
      return { code: 'source-invalid', message: `${agent} cannot use this SKILL.md: ${problem.message}.` }
    default:
      return { code: 'source-invalid', message: `${agent} cannot read this SKILL.md: ${problem.message}.` }
  }
}

const originPath = (home: HomeRoot, absolute: string): string =>
  home.isWithin(absolute) ? displayHomePath(home, absolute) : absolute

/**
 * The referent of a linked source, kept in the home's own lexical world. A
 * realpath also resolves the ancestors of the home itself (`/var` on macOS is
 * reached through `/private/var`), which would turn `~/…` into an absolute
 * path; re-rooting under the home restores it (`write-path.md`).
 */
const referentPath = (home: HomeRoot, absolute: string): string => {
  const referent = realpathSync(absolute)
  const inside = relative(realpathSync(home.root), referent)
  return inside === '' || (!inside.startsWith('..') && !isAbsolute(inside)) ? join(home.root, inside) : referent
}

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
  /**
   * Whether the target agent's own root exists. An unavailable agent is a
   * conflict rather than a warning: the preview names it and offers no execute
   * step (`write-path.md`, conflicts).
   */
  readonly isAgentAvailable?: boolean
  /** The scan's limits; a tree over one gets a `near-cap` warning at plan time. */
  readonly caps?: Caps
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

/**
 * `write-path.md`'s plan-time cap: a tree over the file limit, or one file over
 * the metadata limit, is a warning before anything is written. It does not
 * block — an oversized skill is still the user's to install — but the preview
 * must say so rather than presenting the tree as ordinary.
 */
const capWarnings = (entries: readonly TreeEntry[], fileCount: number, caps: Caps): WriteWarning[] => {
  if (fileCount > caps.maxFiles) {
    return [
      {
        code: 'near-cap',
        message: `the tree has ${fileCount} files, over the ${caps.maxFiles}-file write cap`,
      },
    ]
  }

  const oversized = entries.find((entry) => entry.type === 'file' && (entry.size ?? 0) > caps.maxFileBytes)
  if (oversized !== undefined) {
    return [
      {
        code: 'near-cap',
        message: `${oversized.path} is larger than the ${caps.maxFileBytes}-byte cap`,
      },
    ]
  }

  return []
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

  if (options.isAgentAvailable === false) {
    return blocked(base, {
      code: 'agent-unavailable',
      message: `the agent's own directory does not exist: ${options.agentId}`,
    })
  }

  if (pathExists(options.targetPath)) {
    return blocked(base, {
      code: 'target-exists',
      message: `the target already exists: ${options.targetPath}`,
    })
  }

  try {
    if (!statSync(options.sourcePath).isDirectory()) {
      return blocked(base, {
        code: 'source-not-directory',
        message: `an install copies a directory: ${options.sourcePath}`,
      })
    }
  } catch (error) {
    return blocked(base, unreadable(options.sourcePath, error))
  }

  const manifest = inspectSkillManifest(
    readTextFile(join(options.sourcePath, SKILL_MANIFEST), (options.caps ?? DEFAULT_CAPS).maxFileBytes),
    basename(options.sourcePath),
    SKILL_RULES[options.agentId],
  )
  if (manifest.problem !== undefined) {
    return blocked(base, invalidSource(options.agentId, manifest.problem))
  }

  // A source that is itself a link is read through: the copy, the hash and the
  // named origin are the referent's, while the target keeps the linked entry's
  // own folder name (`write-path.md`).
  let sourcePath: string
  try {
    sourcePath = referentPath(options.home, options.sourcePath)
  } catch (error) {
    return blocked(base, unreadable(options.sourcePath, error))
  }

  let entries: TreeEntry[]
  try {
    entries = collectTree(sourcePath)
  } catch (error) {
    return blocked(base, unreadable(sourcePath, error))
  }

  const hash = treeHash(sourcePath)
  if (hash === null) {
    return blocked(base, {
      code: 'source-unreadable',
      message: `the source tree could not be hashed: ${sourcePath}`,
    })
  }

  const files = entries.filter((entry) => entry.type === 'file')

  return {
    ...base,
    sourcePath,
    entries: entries.map((entry) => ({ ...entry, action: 'create' as const })),
    fileCount: files.length,
    totalBytes: files.reduce((total, entry) => total + (entry.size ?? 0), 0),
    conflicts: [],
    warnings: [
      ...sourceParentWarnings(options.targetPath),
      ...capWarnings(entries, files.length, options.caps ?? DEFAULT_CAPS),
    ],
    expectedSourceHash: hash,
    origin: { kind: 'local-path', path: originPath(options.home, sourcePath) },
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
  /**
   * The managed record's Origin when the path has one. A Detected Installation
   * has none, which is what lets the sheet say Harnspace did not create it.
   */
  readonly origin?: PlanOrigin
}

/**
 * A remove names the tree it will delete and the hash that tree must still have
 * when the rename happens. A symlinked Installation is named by the link alone:
 * its referent is read, hashed and copied like a directory's, but the write
 * deletes the link and never what it points at. A flat skill is a regular file
 * at the tree root, so the same rename-aside sequence removes it.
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

  const origin = options.origin === undefined ? {} : { origin: options.origin }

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
      ...origin,
    }
  }

  // A flat skill is a regular file. `collectTree` names it at the tree root,
  // so the remove renames and verifies that single path exactly as it does a
  // directory's root; anything else is not a skill this app can remove.
  const targetStat = statSync(options.targetPath)
  if (!targetStat.isDirectory() && !targetStat.isFile()) {
    return blocked(base, {
      code: 'target-unreadable',
      message: `the target is neither a file nor a directory: ${options.targetPath}`,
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
    ...origin,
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
    // A flat skill is a regular file; `collectTree` names it at `""` the same
    // way it names a directory root.
    if (!stat.isDirectory() && !stat.isFile()) return null
    return collectTree(targetPath)
  } catch {
    return null
  }
}

interface TreeComparison {
  /** In the backup, absent from the target. */
  readonly created: readonly string[]
  /** In both, with different content or type. */
  readonly replaced: readonly string[]
  /** In the target, absent from the backup; the swap removes it. */
  readonly deleted: readonly string[]
  /** In both with identical content; the swap writes it back byte for byte. */
  readonly unchanged: readonly string[]
}

const compareTrees = (backupEntries: readonly TreeEntry[], currentEntries: readonly TreeEntry[]): TreeComparison => {
  const currentByPath = new Map(currentEntries.map((entry) => [entry.path, entry]))
  // A directory root says nothing about what is at `""`; a root file or symlink
  // does. Excluding the directory root keeps a flat current file from reading as
  // present in the backup just because both use the empty path.
  const backupPaths = new Set(
    backupEntries.filter((entry) => !(entry.path === '' && entry.type === 'dir')).map((entry) => entry.path),
  )
  const created = new Set<string>()
  const replaced = new Set<string>()
  const deleted = new Set<string>()
  const unchanged = new Set<string>()

  for (const entry of backupEntries) {
    // A directory root always exists once anything is restored, so it needs no
    // name. A root file or symlink is the target itself and is compared.
    if (entry.path === '' && entry.type === 'dir') continue

    const current = currentByPath.get(entry.path)
    if (current === undefined) {
      created.add(entry.path)
      continue
    }
    if (current.type !== entry.type) {
      replaced.add(entry.path)
      continue
    }
    if (entry.type === 'file' && current.hash !== entry.hash) {
      replaced.add(entry.path)
      continue
    }
    if (entry.type === 'symlink' && current.symlinkTarget !== entry.symlinkTarget) {
      replaced.add(entry.path)
      continue
    }
    unchanged.add(entry.path)
  }

  // A file the backup never held is undone by the rename that replaces the
  // tree, so the preview names it too rather than letting it disappear silently.
  for (const entry of currentEntries) {
    if ((entry.path === '' && entry.type === 'dir') || backupPaths.has(entry.path)) continue
    deleted.add(entry.path)
  }

  return {
    created: [...created].sort(compareBytes),
    replaced: [...replaced].sort(compareBytes),
    deleted: [...deleted].sort(compareBytes),
    unchanged: [...unchanged].sort(compareBytes),
  }
}

const nameOf = (path: string): string => (path === '' ? 'the target itself' : path)

const restoreWarnings = (comparison: TreeComparison): WriteWarning[] => [
  ...comparison.created.map((path) => ({
    code: 'restore-recreates-path' as const,
    message: `the restore recreates ${nameOf(path)}`,
  })),
  ...comparison.replaced.map((path) => ({
    code: 'restore-file-drifted' as const,
    message: `the restore replaces ${nameOf(path)}, which differs from the backup`,
  })),
  ...comparison.deleted.map((path) => ({
    code: 'restore-deletes-path' as const,
    message: `the restore removes ${nameOf(path)}, which is not in the backup`,
  })),
]

/**
 * A restore is an install whose source is a verified backup, plus a backup of
 * what it replaces (`write-path.md`). Verification happens here, before any
 * target is read for a plan, and again at execution. A manifest that does not
 * parse — absent, or a newer format — has no identity, so it has no plan at
 * all; one that parses but whose files do not verify still has an identity, so
 * it gets a blocked plan the sheet can explain rather than a refusal with
 * nothing to show.
 */
export const planRestore = (options: RestorePlanOptions): RestorePlan => {
  const verification = verifyBackup(options.backupsRoot, options.backupId)
  const manifest = verification.manifest

  if (manifest === undefined) {
    const conflict = verification.isUsable
      ? { code: 'backup-corrupt' as const, message: `the backup cannot be read: ${options.backupId}` }
      : conflictForBackupProblem(verification.problem, verification.message)
    return { kind: 'unusable', conflicts: [conflict] }
  }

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

  if (!verification.isUsable) {
    return {
      kind: 'plan',
      plan: blocked(base, conflictForBackupProblem(verification.problem, verification.message)),
    }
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

  const comparison = compareTrees(manifest.entries, currentEntries)
  const warnings = restoreWarnings(comparison)
  const targetFiles = currentEntries.filter((entry) => entry.type === 'file')
  const targetBytes = targetFiles.reduce((total, entry) => total + (entry.size ?? 0), 0)
  const outcome = restoreOutcome(manifest.phase, manifest.targetExisted, manifest.previousRecord !== undefined)

  // An install's backup describes the state the install created, so it is
  // written back even though the target was absent when the backup was taken.
  // Every other absent-target backup is the undo of a create: restoring it
  // removes whatever is there now, so the plan names those deletions instead.
  if (!isBackupWritingTarget(manifest)) {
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
          writesTarget: false,
          outcome,
          createdPaths: [],
          replacedPaths: [],
          deletedPaths: comparison.deleted,
          unchangedPaths: [],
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
        writesTarget: true,
        outcome,
        createdPaths: comparison.created,
        replacedPaths: comparison.replaced,
        deletedPaths: comparison.deleted,
        unchangedPaths: comparison.unchanged,
        targetBytes,
      },
    },
  }
}
