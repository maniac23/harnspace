import { z } from 'zod'

import { AGENT_IDS } from './agents'

/**
 * The counts-bearing half of `discovery.md`'s `ScanResult`: what the Dashboard
 * and Agents screens need before any detail pane exists. Resources,
 * Installations and Problems join it when the scan lands (#21), and extend this
 * schema rather than declare a second representation of the same result.
 */

export const RESOURCE_KINDS = ['skill', 'plugin', 'mcp'] as const

export type ResourceKind = (typeof RESOURCE_KINDS)[number]

/** What one agent's read of one kind produced, before any item is shown. */
export const KIND_STATES = ['ok', 'empty', 'unavailable', 'unreadable', 'partial'] as const

export type KindState = (typeof KIND_STATES)[number]

export const ScanCountersSchema = z
  .object({
    filesRead: z.number().int().nonnegative(),
    sourcesRead: z.number().int().nonnegative(),
    sourcesAbsent: z.number().int().nonnegative(),
    sourcesUnreadable: z.number().int().nonnegative(),
    installationsProduced: z.number().int().nonnegative(),
    shadowed: z.number().int().nonnegative(),
  })
  .strict()

export const AgentObservationSchema = z
  .object({
    agentId: z.enum(AGENT_IDS),
    available: z.boolean(),
    kinds: z.record(z.enum(RESOURCE_KINDS), z.enum(KIND_STATES)),
    counts: z.record(z.enum(RESOURCE_KINDS), z.number().int().nonnegative()),
  })
  .strict()

export const ScanResultSchema = z
  .object({
    generation: z.number().int().nonnegative(),
    startedAt: z.iso.datetime(),
    completedAt: z.iso.datetime(),
    agents: z.array(AgentObservationSchema),
    counters: ScanCountersSchema,
  })
  .strict()

export type ScanCounters = z.infer<typeof ScanCountersSchema>
export type AgentObservation = z.infer<typeof AgentObservationSchema>
export type ScanResult = z.infer<typeof ScanResultSchema>
