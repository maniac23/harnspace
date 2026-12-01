import { z } from 'zod'

import { BackupIdSchema } from './backups'
import { WRITE_OPERATIONS } from './write-operations'

/**
 * The journal's durable states and the launch recovery vocabulary
 * (`docs/architecture/write-path.md`). This is a leaf module: `write.ts` and
 * `ipc/state.ts` both read it, and neither may read the other.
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

export const RECOVERY_ACTIONS = ['failed', 'committed', 'unresolved'] as const

export type RecoveryAction = (typeof RECOVERY_ACTIONS)[number]

/**
 * One launch recovery as the renderer may show it: identity, operation, what
 * happened and the states it moved between. No paths and no file contents.
 * `backupId` is only present when the backup is what the person must act on.
 */
export const RecoverySummarySchema = z
  .object({
    journalId: z.string().min(1),
    operation: z.enum(WRITE_OPERATIONS),
    action: z.enum(RECOVERY_ACTIONS),
    from: z.enum(JOURNAL_STATES),
    to: z.enum(JOURNAL_STATES),
    backupId: BackupIdSchema.optional(),
  })
  .strict()

export type RecoverySummary = z.infer<typeof RecoverySummarySchema>
