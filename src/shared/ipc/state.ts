import { z } from 'zod'

import { AGENT_IDS } from '../agents'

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
 * The part of `AppState` this slice of M0 can truthfully fill. The scan result,
 * adapters and backups join it as their milestones land; the state shape and
 * its `revision` ordering are already `ipc.md`'s.
 */
export const AppStateSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    setupCompleted: z.boolean(),
    settings: SettingsSchema,
  })
  .strict()

export type AppState = z.infer<typeof AppStateSchema>
