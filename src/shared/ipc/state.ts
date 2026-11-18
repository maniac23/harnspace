import { z } from 'zod'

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
 * The state the renderer renders from, as far as this slice can truthfully
 * fill it (`docs/architecture/ipc.md`). `adapters` and `backups` join it with
 * their milestones; the scan carries only the counts-bearing fields until #21.
 * `revision` orders pushes, so a screen is stale exactly when its revision is
 * older than main's, and `scan` is null until the first import completes.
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
    scan: ScanResultSchema.nullable(),
  })
  .strict()

export type AppState = z.infer<typeof AppStateSchema>
