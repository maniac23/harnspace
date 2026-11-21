import type { AgentId } from './agents'
import type { McpServerEntry } from './mcp'
import { normaliseResourceName, type Installation, type ScanResult } from './scan'

/**
 * The entry `mcp:copyJson` names, resolved the way the table draws it: the
 * non-shadowed Installation for one (agent, normalised name), then the parsed
 * resource it points at. A shadowed copy is not the entry its agent loads, and
 * the view never offers it, so copying one would copy something the screen does
 * not show.
 *
 * The resource is matched on its own name as well as the path: one config file
 * can hold two keys that normalise alike, and the winner's spelling is the one
 * the Installation carries.
 */
const findMcpInstallation = (scan: ScanResult | null, agentId: AgentId, name: string): Installation | null => {
  if (scan === null) return null
  const key = normaliseResourceName(name)

  return (
    scan.installations.find(
      (candidate) =>
        candidate.kind === 'mcp' &&
        candidate.agentId === agentId &&
        candidate.shadowedBy === undefined &&
        normaliseResourceName(candidate.name) === key,
    ) ?? null
  )
}

export const findMcpEntry = (scan: ScanResult | null, agentId: AgentId, name: string): McpServerEntry | null => {
  const installation = findMcpInstallation(scan, agentId, name)
  if (installation === null || scan === null) return null

  const resource = scan.resources.find(
    (candidate) =>
      candidate.kind === 'mcp' &&
      candidate.agentId === agentId &&
      candidate.sourceId === installation.sourceId &&
      candidate.path === installation.resourcePath &&
      candidate.name === installation.name,
  )

  return resource?.mcp ?? null
}
