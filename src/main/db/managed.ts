import type { Database } from 'better-sqlite3'

import { AGENT_IDS, type AgentId } from '../../shared/agents'
import type { ManagedBaseline } from '../scan/scan'

/**
 * The durable baseline the scan takes as input (`discovery.md`). Matching
 * ignores the source id, so the read returns only what a match needs. A row
 * naming an agent the registry no longer understands is dropped rather than
 * cast: it can match nothing, and a stale id in a durable table must not
 * become a type lie.
 */

const isAgentId = (value: string): value is AgentId => (AGENT_IDS as readonly string[]).includes(value)

interface ManagedRow {
  readonly agent_id: string
  readonly path: string
  readonly tree_hash: string
  readonly installed_at: string
  readonly origin_path: string
}

export const readManagedBaseline = (db: Database): ManagedBaseline[] => {
  const rows = db
    .prepare('SELECT agent_id, path, tree_hash, installed_at, origin_path FROM managed_installation')
    .all() as ManagedRow[]
  const baseline: ManagedBaseline[] = []

  for (const row of rows) {
    if (isAgentId(row.agent_id)) {
      baseline.push({
        agentId: row.agent_id,
        path: row.path,
        treeHash: row.tree_hash,
        installedAt: row.installed_at,
        origin: row.origin_path,
      })
    }
  }

  return baseline
}
