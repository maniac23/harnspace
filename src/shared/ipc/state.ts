import { z } from 'zod'

import { AdapterDescriptorSchema } from '../adapters/schema'
import { AGENT_IDS } from '../agents'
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
 * The three things a Reveal button can point at. `backup` is part of the
 * contract from the start so the union does not grow a kind later; it resolves
 * `not-found` until backups are indexed (#41).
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
  z.object({ kind: z.literal('backup'), backupId: z.string().min(1) }).strict(),
])

export type RevealTarget = z.infer<typeof RevealTargetSchema>

/**
 * The state the renderer renders from, as far as this slice can truthfully
 * fill it (`docs/architecture/ipc.md`). `backups` joins it with its milestone.
 * `revision` orders pushes, so a screen is stale exactly when its revision is
 * older than main's, and `scan` is null until the first import completes.
 * `adapters` is the registry, so a source's path can be revealed even when it
 * is absent and produced no resource.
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
  })
  .strict()

export type AppState = z.infer<typeof AppStateSchema>
