import { z } from 'zod'

import { AGENT_IDS } from './agents'
import { BackupRefSchema, type BackupPhase } from './backups'
import { InstallationRefSchema } from './ipc/state'
import { INSTALLATION_STATUSES } from './scan'
import { WRITE_OPERATIONS } from './write-operations'

export { WRITE_OPERATIONS } from './write-operations'
export type { WriteOperation } from './write-operations'

/**
 * The write plan and the preview handshake, as they cross the bridge
 * (`docs/architecture/ipc.md`). The plan is built in main and returned for
 * display; it is never sent back, so the renderer only ever parses it.
 *
 * The closed unions live here rather than in `main/write/plan.ts` so the
 * preview's copy map can be exhaustive over the same list the planner uses,
 * and the channel schemas and the executor cannot drift apart.
 */

export const CONFLICT_CODES = [
  'target-exists',
  'target-absent',
  'target-outside-home',
  'target-unreadable',
  'agent-unavailable',
  'source-absent',
  'source-not-directory',
  'source-invalid',
  'source-unreadable',
  'escaping-symlink',
  'backup-absent',
  'backup-corrupt',
  'backup-unknown-format',
] as const

export type ConflictCode = (typeof CONFLICT_CODES)[number]

export const WARNING_CODES = [
  'source-parent-absent',
  'restore-recreates-path',
  'restore-file-drifted',
  'restore-deletes-path',
  'near-cap',
] as const

export type WarningCode = (typeof WARNING_CODES)[number]

/**
 * The journal's durable states (`write-path.md`). States advance monotonically
 * and every transition is written before the action it describes, so a crash
 * never claims more progress than happened.
 */
export const JOURNAL_STATES = [
  'planned',
  'backed-up',
  'staged',
  'swapped',
  'verified',
  'committed',
  'failed',
  'unresolved',
] as const

export type JournalState = (typeof JOURNAL_STATES)[number]

/** The steps a failed execute names, in the write path's own order. */
export const WRITE_STEPS = ['plan', 'backup', 'stage', 'swap', 'verify', 'commit', 'rollback'] as const

export type WriteStep = (typeof WRITE_STEPS)[number]

/**
 * The closed failure codes a write records. `unknown` is the honest answer
 * when a journal row's failure is missing or unreadable; it is not a step.
 * Kept here so the log's typed fields and the executor read one vocabulary.
 */
export const WRITE_FAILURE_CODES = [
  'source-changed',
  'target-exists',
  'target-absent',
  'verification-mismatch',
  'rollback-failed',
  'insufficient-space',
  'interrupted',
  'unknown',
] as const

export type WriteFailureCode = (typeof WRITE_FAILURE_CODES)[number]

/** Whether a reader's agent has its own directory on this machine. */
export const READER_AVAILABILITIES = ['available', 'potential'] as const

export type ReaderAvailability = (typeof READER_AVAILABILITIES)[number]

/**
 * One other (agent, source) pair that resolves to a path a write touches. A
 * potential reader is named, but its agent has no directory yet; the copy says
 * so rather than silently calling it a reader.
 */
export const WriteReaderSchema = z
  .object({
    agentId: z.enum(AGENT_IDS),
    sourceId: z.string().min(1),
    availability: z.enum(READER_AVAILABILITIES),
  })
  .strict()

export type WriteReader = z.infer<typeof WriteReaderSchema>

/** One entry of a written tree: `''` is the tree root. */
export const TreeEntrySchema = z
  .object({
    path: z.string(),
    type: z.enum(['file', 'dir', 'symlink']),
    mode: z.number().int().nonnegative(),
    size: z.number().int().nonnegative().optional(),
    hash: z.string().min(1).optional(),
    symlinkTarget: z.string().optional(),
  })
  .strict()

export type TreeEntry = z.infer<typeof TreeEntrySchema>

export const PlanEntrySchema = TreeEntrySchema.extend({
  action: z.enum(['create', 'replace', 'delete']),
}).strict()

export type PlanEntry = z.infer<typeof PlanEntrySchema>

export const WriteConflictSchema = z
  .object({
    code: z.enum(CONFLICT_CODES),
    message: z.string(),
  })
  .strict()

export type WriteConflict = z.infer<typeof WriteConflictSchema>

export const WriteWarningSchema = z
  .object({
    code: z.enum(WARNING_CODES),
    message: z.string(),
  })
  .strict()

export type WriteWarning = z.infer<typeof WriteWarningSchema>

/** Where a resource came from; the managed record stores it (`data.md`). */
export const PlanOriginSchema = z
  .object({
    kind: z.enum(['local-path', 'git-url']),
    path: z.string().min(1),
  })
  .strict()

export type PlanOrigin = z.infer<typeof PlanOriginSchema>

export const InstallationStatusOrAbsentSchema = z.enum([...INSTALLATION_STATUSES, 'absent'])

export type InstallationStatusOrAbsent = z.infer<typeof InstallationStatusOrAbsentSchema>

/**
 * What a committed restore leaves behind. A `before` backup of an absent target
 * is the undo of a create, so it removes the target. Every other restore writes
 * files; whether they are Managed or Detected follows the record the manifest
 * carries.
 */
export const RESTORE_OUTCOMES = ['managed', 'detected', 'removed'] as const

export type RestoreOutcome = (typeof RESTORE_OUTCOMES)[number]

/**
 * The plan's outcome, from the backup's own facts. `isTargetPresent` is the
 * manifest's `targetExisted`, not the current target. Verification rejects an
 * `after` backup without a record, so the executor never sees that pair; the
 * selector stays total for the preview schema.
 */
export const restoreOutcome = (phase: BackupPhase, isTargetPresent: boolean, hasRecord: boolean): RestoreOutcome => {
  if (phase === 'before' && !isTargetPresent) return 'removed'
  return hasRecord ? 'managed' : 'detected'
}

/**
 * What a restore will change, as a preview must be able to say it: which paths
 * are created, replaced, deleted, or left unchanged but rewritten by the
 * whole-tree swap (`write-path.md`, Restore). The outcome and the four
 * categories are carried together so the committed sheet can describe the
 * result without re-reading the backup.
 */
export const RestoreDetailSchema = z
  .object({
    /** True when the restore writes a tree; false when it restores absence. */
    writesTarget: z.boolean(),
    outcome: z.enum(RESTORE_OUTCOMES),
    createdPaths: z.array(z.string()).readonly(),
    replacedPaths: z.array(z.string()).readonly(),
    deletedPaths: z.array(z.string()).readonly(),
    unchangedPaths: z.array(z.string()).readonly(),
    /** Bytes the current target occupies, which the undo backup must copy. */
    targetBytes: z.number().int().nonnegative(),
  })
  .strict()

export type RestoreDetail = z.infer<typeof RestoreDetailSchema>

/**
 * `write-path.md`'s immutable plan. `targetPath` and `sourcePath` are resolved
 * absolute paths: they arrive in the renderer as output for display only, and
 * no channel ever accepts one back.
 */
export const WritePlanSchema = z
  .object({
    kind: z.enum(WRITE_OPERATIONS),
    agentId: z.enum(AGENT_IDS),
    sourceId: z.string().min(1),
    resourceName: z.string().min(1),
    targetPath: z.string().min(1),
    sourcePath: z.string().min(1).optional(),
    entries: z.array(PlanEntrySchema).readonly(),
    fileCount: z.number().int().nonnegative(),
    totalBytes: z.number().int().nonnegative(),
    targetStatus: InstallationStatusOrAbsentSchema,
    otherReaders: z.array(WriteReaderSchema).readonly(),
    conflicts: z.array(WriteConflictSchema).readonly(),
    warnings: z.array(WriteWarningSchema).readonly(),
    expectedSourceHash: z.string().min(1).optional(),
    expectedTargetHash: z.string().min(1).optional(),
    backupId: z.string().min(1).optional(),
    /**
     * Install: where the copy came from. Remove: the managed record's Origin,
     * present only when Agent Hub created the files.
     */
    origin: PlanOriginSchema.optional(),
    restore: RestoreDetailSchema.optional(),
  })
  .strict()

export type WritePlan = z.infer<typeof WritePlanSchema>

/**
 * What `writes:previewInstall` replies with. Main keeps the plan under the
 * single-use id, so the renderer never holds the thing execution consumes.
 */
export const PreviewOutcomeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('cancelled') }).strict(),
  z
    .object({
      kind: z.literal('planned'),
      planId: z.string().min(1),
      plan: WritePlanSchema,
    })
    .strict(),
])

export type PreviewOutcome = z.infer<typeof PreviewOutcomeSchema>

/**
 * `from` is an existing Installation — the "install to another agent" variant.
 * Without it, main opens the directory picker itself, so no path crosses the
 * bridge in either direction (`ipc.md`).
 */
export const PreviewInstallInputSchema = z
  .object({
    agentId: z.enum(AGENT_IDS),
    from: InstallationRefSchema.optional(),
  })
  .strict()

export type PreviewInstallInput = z.infer<typeof PreviewInstallInputSchema>

/**
 * `writes:previewRemove` names the Installation the way a route does, and main
 * resolves the tree it would delete from the last scan. No path crosses the
 * bridge in either direction (`ipc.md`).
 */
export const PreviewRemoveInputSchema = InstallationRefSchema

export type PreviewRemoveInput = z.infer<typeof PreviewRemoveInputSchema>

/**
 * `writes:previewRestore` names the backup by id; main verifies it, resolves
 * its Installation from the manifest and plans against the current target. No
 * path crosses the bridge (`ipc.md`).
 */
export const PreviewRestoreInputSchema = BackupRefSchema

export type PreviewRestoreInput = z.infer<typeof PreviewRestoreInputSchema>

export const ExecuteInputSchema = z
  .object({
    planId: z.string().min(1),
  })
  .strict()

export type ExecuteInput = z.infer<typeof ExecuteInputSchema>

/**
 * The outcome of an execute call. A failure is data, not an error code: the
 * step names the write path's own sequence, and an `unresolved` write is
 * `failed` with `step: 'rollback'` (`ipc.md`). A committed write carries the
 * backups retention pruned, so the count is visible rather than implied
 * (`write-path.md`).
 */
export const WriteOutcomeSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('committed'), pruned: z.number().int().nonnegative() }).strict(),
  z
    .object({
      status: z.literal('failed'),
      journalId: z.string().min(1),
      step: z.enum(WRITE_STEPS),
      backupId: z.string().min(1).optional(),
    })
    .strict(),
])

export type WriteOutcome = z.infer<typeof WriteOutcomeSchema>

/**
 * Advisory, lossy progress: one event per journal state, before the action it
 * describes, and no terminal message — the state push ends the display.
 */
export const WriteProgressSchema = z
  .object({
    planId: z.string().min(1),
    operation: z.enum(WRITE_OPERATIONS),
    state: z.enum(JOURNAL_STATES),
  })
  .strict()

export type WriteProgress = z.infer<typeof WriteProgressSchema>
