import type { Database } from 'better-sqlite3'

import type { AgentId } from '../../shared/agents'
import type { HomeRoot } from '../paths'
import type { RestorableRecord } from './backup'
import { storedPath } from './paths'

/** The one Resource kind the write path manages today (`data.md`). */
export const MANAGED_KIND = 'skill'

/**
 * The one read of the managed record a write is about to displace. An install
 * that finds nothing has no record, a remove of a Managed Installation has the
 * identity its backup must carry, and a restore backs up whatever is managed
 * now so undoing the restore puts that identity back (`backup-format.md`).
 */

interface ManagedRow {
  readonly tree_hash: string
  readonly installed_at: string
  readonly origin_kind: string
  readonly origin_path: string
}

const isOriginKind = (value: string): value is RestorableRecord['origin']['kind'] =>
  value === 'local-path' || value === 'git-url'

const recordOf = (row: ManagedRow | undefined): RestorableRecord | undefined => {
  // A record whose origin kind this build does not understand is not identity
  // it can reproduce, so it is treated as no record rather than cast.
  if (row === undefined || !isOriginKind(row.origin_kind)) return undefined

  return {
    origin: { kind: row.origin_kind, path: row.origin_path },
    installedAt: row.installed_at,
    treeHash: row.tree_hash,
  }
}

const SELECT = `SELECT tree_hash, installed_at, origin_kind, origin_path FROM managed_installation`

export const readManagedRecord = (
  db: Database,
  home: HomeRoot,
  agentId: AgentId,
  targetPath: string,
): RestorableRecord | undefined =>
  recordOf(
    db.prepare(`${SELECT} WHERE agent_id = ? AND path = ?`).get(agentId, storedPath(home, targetPath)) as
      ManagedRow | undefined,
  )

/**
 * Whether Agent Hub created the files at a path, whichever pair installed them.
 * A neutral directory has one tree and several readers; removing it through a
 * compat row must not claim it was made by "another tool" merely because the
 * record lives under the agent that installed it. The pair's own record wins;
 * any other record over the same path is the fallback.
 */
export const readManagedRecordAtPath = (
  db: Database,
  home: HomeRoot,
  agentId: AgentId,
  targetPath: string,
): RestorableRecord | undefined => {
  const own = readManagedRecord(db, home, agentId, targetPath)
  if (own !== undefined) return own

  const stored = storedPath(home, targetPath)
  return recordOf(
    db.prepare(`${SELECT} WHERE path = ? ORDER BY installed_at DESC LIMIT 1`).get(stored) as ManagedRow | undefined,
  )
}
