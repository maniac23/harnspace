import { z } from 'zod'

import { AdapterDescriptorSchema } from '../adapters/schema'
import { AGENT_IDS } from '../agents'
import { BackupIdSchema, BackupSummarySchema } from '../backups'
import { RecoverySummarySchema } from '../journal'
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
 * Whether an agent's own directory exists, read live when state is composed.
 * This is not a scan observation: it is known before resources are read, so
 * Setup can disclose an available agent without a completed scan, and a root
 * that has appeared since the last scan is not hidden by a stale result.
 */
export const AgentAvailabilitySchema = z
  .object({
    agentId: z.enum(AGENT_IDS),
    isAvailable: z.boolean(),
  })
  .strict()

export type AgentAvailability = z.infer<typeof AgentAvailabilitySchema>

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
 * The closed reasons a scan pass can fail. The renderer needs the class of
 * failure, not a sentence per code: the banner says the pass failed and the log
 * carries the code. A free-form message from a handler stays in the log and
 * never crosses the bridge (`diagnostics.md`).
 */
export const SCAN_FAILURE_CODES = ['scan-failed', 'import-failed'] as const

export const ScanFailureCodeSchema = z.enum(SCAN_FAILURE_CODES)

export type ScanFailureCode = (typeof SCAN_FAILURE_CODES)[number]

/**
 * The last pass's outcome. A successful import advances `generation`; a failed
 * pass names the generation it tried and leaves `scan` at the last good import.
 * The pair is what lets a committed write sheet wait for a *newer successful*
 * scan rather than any newer revision (`skills-ux.md`).
 */
export const LastScanOutcomeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ok'), generation: z.number().int().nonnegative() }).strict(),
  z
    .object({
      kind: z.literal('failed'),
      generation: z.number().int().nonnegative(),
      code: ScanFailureCodeSchema,
    })
    .strict(),
])

export type LastScanOutcome = z.infer<typeof LastScanOutcomeSchema>

/**
 * The state the renderer renders from (`docs/architecture/ipc.md`). `revision`
 * orders pushes, so a screen is stale exactly when its revision is older than
 * main's, and `scan` is null until the first import completes. `adapters` is the
 * registry, so a source's path can be revealed even when it is absent and
 * produced no resource; `backups` is the manifests, newest first, without their
 * file entries.
 *
 * `lastScanOutcome` is the last pass, not the last import: a failed pass keeps
 * the last good `scan` and still advances this field's generation, so the shell
 * can say the refresh failed while every screen keeps its rows.
 *
 * `recoveries` is what this launch's journal reconciliation did. It is
 * session-only: an empty array on a clean launch, and the same launch's answer
 * on every later composition. The renderer derives the notice and attention
 * row from it; main carries only the facts it already wrote to the journal.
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
    /** Live filesystem facts, independent of the scan and the selection. */
    availability: z.array(AgentAvailabilitySchema).readonly(),
    adapters: z.array(AdapterDescriptorSchema).readonly(),
    scan: ScanResultSchema.nullable(),
    lastScanOutcome: LastScanOutcomeSchema.nullable(),
    backups: z.array(BackupSummarySchema).readonly(),
    /** Backups retention pruned during this launch, so the count stays visible. */
    backupsPruned: z.number().int().nonnegative(),
    /** This launch's journal recoveries; empty when nothing was interrupted. */
    recoveries: z.array(RecoverySummarySchema).readonly(),
  })
  .strict()

export type AppState = z.infer<typeof AppStateSchema>
