import { z } from 'zod'

import { AGENT_IDS } from './agents'
import { INSTALLATION_STATUSES } from './scan'
import { WRITE_OPERATIONS } from './write-operations'

/**
 * How many backups retention keeps, global and oldest-first. Stated here rather
 * than in the write path because the Backups screen says the number and the
 * renderer may not import main (`docs/architecture/ipc.md`).
 */
export const BACKUP_LIMIT = 20

/**
 * Which side of a write a backup describes: `before` copies what a remove or
 * restore replaces, `after` copies what an install creates. The manifest is the
 * wire's source for both, so the union lives here (`backup-format.md`).
 */
export const BACKUP_PHASES = ['before', 'after'] as const

export type BackupPhase = (typeof BACKUP_PHASES)[number]

/**
 * What a backup's `files/` path holds: a mirrored tree, or one flat file. A
 * flat skill is a single `<id>.md`, so its backup cannot be a directory; the
 * marker is what keeps that backup from reading as an empty tree
 * (`backup-format.md`, The manifest).
 */
export const BACKUP_LAYOUTS = ['tree', 'file'] as const

export type BackupLayout = (typeof BACKUP_LAYOUTS)[number]

/**
 * A Backup as `Settings → Backups` lists it (`docs/architecture/ipc.md`,
 * `docs/architecture/backup-format.md`). A usable summary is the manifest minus
 * its `entries` and `previousRecord`; an unusable one is a directory whose
 * manifest is absent, unreadable or a newer format, and then there is nothing
 * to state but its id and that it cannot be restored.
 *
 * Entries, sizes and hashes are verified when a restore is previewed, not when
 * a list is drawn, so `usable` means the manifest parses and its version is
 * understood.
 */
const BackupSummaryIdSchema = z.string().min(1)

export const BackupSummarySchema = z.discriminatedUnion('usable', [
  z.object({ id: BackupSummaryIdSchema, usable: z.literal(false) }).strict(),
  z
    .object({
      id: BackupSummaryIdSchema,
      usable: z.literal(true),
      createdAt: z.string(),
      operation: z.enum(WRITE_OPERATIONS),
      agentId: z.enum(AGENT_IDS),
      sourceId: z.string(),
      resourceName: z.string(),
      targetPath: z.string(),
      targetExisted: z.boolean(),
      phase: z.enum(BACKUP_PHASES),
      layout: z.enum(BACKUP_LAYOUTS),
      status: z.enum([...INSTALLATION_STATUSES, 'absent']),
      fileCount: z.number().int().nonnegative(),
      totalBytes: z.number().int().nonnegative(),
    })
    .strict(),
])

export type BackupSummary = z.infer<typeof BackupSummarySchema>

/**
 * A backup is named by its id, never by a path: the id is the directory name
 * below the backups root, and the one shape a request may carry
 * (`docs/architecture/ipc.md`). One segment, never `.` or `..`, keeps the
 * bridge from becoming a filesystem API.
 */
export const BackupIdSchema = z
  .string()
  .min(1)
  .regex(/^[^/\\]+$/)
  .refine((id) => id !== '.' && id !== '..', 'a backup id names a directory, not a relative path')

export const BackupRefSchema = z
  .object({
    backupId: BackupIdSchema,
  })
  .strict()

export type BackupRef = z.infer<typeof BackupRefSchema>
