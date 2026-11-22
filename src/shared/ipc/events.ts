import { z } from 'zod'

import { AGENT_IDS } from '../agents'

/**
 * The push payloads `docs/architecture/ipc.md` defines. They are events, not
 * state: none of them is terminal, and a dropped one must never strand a
 * screen — the state push is what ends a progress display. `WriteProgress`
 * belongs to its plan and lives in `shared/write.ts`; the diagnostic records
 * arrive with the milestone that emits them.
 */

/**
 * One source of one agent has been read. `index` is 1-based and `total` counts
 * the sources of available selected agents only, because an unavailable agent's
 * sources are never read (`discovery.md`).
 */
export const ScanProgressSchema = z
  .object({
    generation: z.number().int().nonnegative(),
    agentId: z.enum(AGENT_IDS),
    sourceId: z.string().min(1),
    index: z.number().int().positive(),
    total: z.number().int().positive(),
  })
  .strict()

export type ScanProgress = z.infer<typeof ScanProgressSchema>
