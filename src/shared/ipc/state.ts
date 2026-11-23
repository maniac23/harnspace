import { z } from 'zod'

import { AdapterDescriptorSchema } from '../adapters/schema'
import { AGENT_IDS } from '../agents'
import { BackupIdSchema, BackupSummarySchema } from '../backups'
import { ScanResultSchema } from '../scan'

export const THEMES = ['light', 'dark', 'system'] as const

export type Theme = (typeof THEMES)[number]

/**
 * The app metadata `app_meta` maps onto. Every value is strict, so a patch
 * carrying an unknown key is refused rather than silently ignored.
 */
export const SettingsSchema = z
  .object({
    theme: z.enum(THEMES),
    agentSelection: z.array(z.enum(AGENT_IDS)),
  })
  .strict()

export const SettingsPatchSchema = z
  .object({
    theme: z.enum(THEMES).optional(),
    agentSelection: z.array(z.enum(AGENT_IDS)).optional(),
  })
  .strict()

export type Settings = z.infer<typeof SettingsSchema>
export type SettingsPatch = z.infer<typeof SettingsPatchSchema>

/**
 * One Installation named the way the routes name it: the display name, never a
 * path (`docs/architecture/ipc.md`). A stale name resolves to `not-found`.
 */
export const InstallationRefSchema = z
  .object({
    agentId: z.enum(AGENT_IDS),
    sourceId: z.string().min(1),
    resourceName: z.string().min(1),
  })
  .strict()

export type InstallationRef = z.infer<typeof InstallationRefSchema>

/**
 * The three things a Reveal button can point at. `backup` resolves to the
 * backup's own directory; a pruned or deleted one is `not-found`.
 */
export const RevealTargetSchema = z.discriminatedUnion('kind', [
  z
    .object({ kind: z.literal('installation') })
    .extend(InstallationRefSchema.shape)
    .strict(),
  z
    .object({
      kind: z.literal('source'),
      agentId: z.enum(AGENT_IDS),
      sourceId: z.string().min(1),
    })
    .strict(),
  z.object({ kind: z.literal('backup'), backupId: BackupIdSchema }).strict(),
])

export type RevealTarget = z.infer<typeof RevealTargetSchema>

/**
 * The state the renderer renders from (`docs/architecture/ipc.md`). `revision`
 * orders pushes, so a screen is stale exactly when its revision is older than
 * main's, and `scan` is null until the first import completes. `adapters` is the
 * registry, so a source's path can be revealed even when it is absent and
 * produced no resource; `backups` is the manifests, newest first, without their
 * file entries.
 *
 * `appVersion` is in the state rather than behind a channel of its own:
 * ADR-0006.
 */
export const AppStateSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    appVersion: z.string(),
    setupCompleted: z.boolean(),
    settings: SettingsSchema,
    adapters: z.array(AdapterDescriptorSchema).readonly(),
    scan: ScanResultSchema.nullable(),
    backups: z.array(BackupSummarySchema).readonly(),
    /** Backups retention pruned during this launch, so the count stays visible. */
    backupsPruned: z.number().int().nonnegative(),
  })
  .strict()

export type AppState = z.infer<typeof AppStateSchema>
