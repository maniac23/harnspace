import type { AdapterDescriptor } from '../../../shared/adapters/types'
import { agentRank, type AgentId } from '../../../shared/agents'
import {
  installationStatusRank,
  normaliseResourceName,
  type HomePath,
  type Installation,
  type InstallationStatus,
  type ResourceKind,
  type ScanResult,
} from '../../../shared/scan'
import { agentDisplayName } from './agents'
import { problemCopy } from './problem-copy'
import { RESOURCE_KIND_LABELS } from './resource-kinds'

/**
 * The Dashboard's attention list is renderer-derived (`docs/architecture/ipc.md`):
 * main computes the scan, the renderer decides what needs a person's eyes.
 *
 * This ticket's list holds the two conditions that change a live Installation's
 * status — Broken and Drifted. Discovery's wider condition model, including a
 * shadowed Managed installation, needs the detail view that explains it (#27),
 * so this list does not yet carry those conditions.
 *
 * `sourceId` travels with the row because `skills-ux.md` names an affected
 * Installation by agent and source; the route that receives it is #27's.
 */

type AttentionStatus = Extract<InstallationStatus, 'broken' | 'drifted'>

export interface AttentionRow {
  /** Stable within one scan: the Installation's own identity plus its path. */
  readonly key: string
  readonly agentId: AgentId
  readonly agentName: string
  readonly sourceId: string
  readonly kind: ResourceKind
  readonly kindLabel: string
  readonly name: string
  readonly status: AttentionStatus
  readonly path: HomePath
  /** Where the row lands: the skill detail, the MCP drill-down, or the plugin group. */
  readonly href: string
  /** The Broken condition's own explanation; a Drifted row has none. */
  readonly problemMessage?: string
}

/**
 * `skills-ux.md` fixes the link contract: `/skills/<normalised name>` plus
 * `?agent=&source=` names the exact Installation. MCP uses the same query with
 * its own drill-down, and plugins have no detail route in the MVP, so their row
 * lands on the agent's group. The targets are `renderer-host.md`'s route table;
 * a screen that has not shipped yet resolves to NotFound rather than leaving
 * the row inert. Names are path segments, so they are encoded.
 */
const hrefOf = (installation: Installation): string => {
  const name = encodeURIComponent(normaliseResourceName(installation.name))
  const query = `agent=${encodeURIComponent(installation.agentId)}&source=${encodeURIComponent(installation.sourceId)}`

  switch (installation.kind) {
    case 'skill':
      return `/skills/${name}?${query}`
    case 'mcp':
      return `/mcp/${name}?${query}`
    case 'plugin':
      return `/plugins?${query}`
  }
}

export type AttentionSurface =
  | { readonly kind: 'no-scan' }
  | { readonly kind: 'clear' }
  | { readonly kind: 'conditions'; readonly rows: readonly AttentionRow[] }

const isAttentionStatus = (status: InstallationStatus): status is AttentionStatus =>
  status === 'broken' || status === 'drifted'

const isAttentionInstallation = (
  installation: Installation,
): installation is Installation & { readonly status: AttentionStatus } =>
  installation.shadowedBy === undefined && isAttentionStatus(installation.status)

const rowOf = (
  installation: Installation & { readonly status: AttentionStatus },
  adapters: readonly AdapterDescriptor[],
) => {
  const row: AttentionRow = {
    key: `${installation.agentId}\0${installation.sourceId}\0${installation.kind}\0${normaliseResourceName(installation.name)}\0${installation.resourcePath}`,
    agentId: installation.agentId,
    agentName: agentDisplayName(adapters, installation.agentId),
    sourceId: installation.sourceId,
    kind: installation.kind,
    kindLabel: RESOURCE_KIND_LABELS[installation.kind],
    name: installation.name,
    status: installation.status,
    path: installation.resourcePath,
    href: hrefOf(installation),
  }
  return installation.problem === undefined
    ? row
    : { ...row, problemMessage: problemCopy(installation.problem, installation.kind) }
}

export const deriveAttentionSurface = (
  scan: ScanResult | null,
  adapters: readonly AdapterDescriptor[],
): AttentionSurface => {
  if (scan === null) return { kind: 'no-scan' }

  const rows = scan.installations
    .filter(isAttentionInstallation)
    .map((installation) => rowOf(installation, adapters))
    .sort(
      (left, right) =>
        installationStatusRank(right.status) - installationStatusRank(left.status) ||
        agentRank(left.agentId) - agentRank(right.agentId) ||
        (left.name < right.name ? -1 : left.name > right.name ? 1 : 0) ||
        (left.kind < right.kind ? -1 : left.kind > right.kind ? 1 : 0),
    )

  return rows.length === 0 ? { kind: 'clear' } : { kind: 'conditions', rows }
}
