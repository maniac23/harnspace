import type { AdapterDescriptor, SourceDescriptor } from '../../../shared/adapters/types'
import { agentRank, type AgentId } from '../../../shared/agents'
import {
  RESOURCE_KINDS,
  type HomePath,
  type KindState,
  type Problem,
  type ResourceKind,
  type ScanResult,
  type SourceRole,
} from '../../../shared/scan'
import { RESOURCE_KIND_LABELS, RESOURCE_KIND_PLURALS } from './resource-kinds'

/**
 * The Dashboard's availability line and the Agents screen read the same
 * derivation. Both are renderer-derived from the one pushed state
 * (`docs/architecture/ipc.md`): the scan supplies what was observed, and the
 * registry's descriptors supply the paths even for an agent that is absent or
 * was not selected.
 *
 * Availability is a property of the directory, not of a source
 * (`GLOSSARY.md`): an agent exists when any of its `rootPath` entries does
 * (`adapters.md`, rule 3). The scan is the only observer, so `null` means no
 * completed observation for that agent — never "not available". Selection is a
 * separate filter and never rewrites the availability fact.
 */

export interface AgentSourcePath {
  readonly sourceId: string
  readonly path: HomePath
  readonly role: SourceRole
  /** True when the scan named this exact source in a `kind-unavailable` problem. */
  readonly isUnreadable: boolean
}

export interface AgentKindGroup {
  readonly kind: ResourceKind
  readonly label: string
  readonly plural: string
  /** Non-shadowed Installations of this kind, as the scan counted them. */
  readonly count: number
  readonly state: KindState | null
  readonly paths: readonly AgentSourcePath[]
  /** The source the scan failed to read, when it named one. */
  readonly unreadableSourceId?: string
}

export interface AgentRow {
  readonly agentId: AgentId
  readonly name: string
  readonly isSelected: boolean
  /** `null` until a completed scan observed this agent. */
  readonly isAvailable: boolean | null
  readonly counts: Readonly<Record<ResourceKind, number>>
  readonly groups: readonly AgentKindGroup[]
  readonly unreadableGroups: readonly AgentKindGroup[]
}

export type AgentSummaryKind = 'no-scan' | 'none-selected' | 'awaiting-scan' | 'none-available' | 'some'

export interface AgentSummary {
  readonly kind: AgentSummaryKind
  readonly total: number
  readonly selected: number
  /** Selected agents the last scan observed as available. */
  readonly available: number
}

export interface AgentsSurface {
  readonly agents: readonly AgentRow[]
  readonly summary: AgentSummary
}

/**
 * The zero-agent case both Setup and Settings → Agents explain. A surface with
 * no rows is a registry fault, not a machine with no agents, so it is false.
 */
export const hasNoAvailableAgents = (surface: AgentsSurface): boolean =>
  surface.agents.length > 0 && surface.agents.every((agent) => agent.isAvailable === false)

export type AgentAvailability = 'available' | 'unavailable' | 'unknown'

export type AgentDisplayState = AgentAvailability | 'not-selected'

/** Availability is a fact about the directory, whichever way the selection is set. */
export const agentAvailabilityOf = (agent: AgentRow): AgentAvailability => {
  if (agent.isAvailable === null) return 'unknown'
  return agent.isAvailable ? 'available' : 'unavailable'
}

/** The Agents screen's label adds selection to the availability fact. */
export const agentDisplayStateOf = (agent: AgentRow): AgentDisplayState =>
  agent.isSelected ? agentAvailabilityOf(agent) : 'not-selected'

export const AGENT_AVAILABILITY_LABELS: Readonly<Record<AgentDisplayState, string>> = {
  available: 'Available',
  unavailable: 'Not available',
  'not-selected': 'Not selected',
  unknown: 'Not scanned yet',
}

const ZERO_COUNTS: Readonly<Record<ResourceKind, number>> = { skill: 0, plugin: 0, mcp: 0 }

/** The display name the registry carries, or the id when it has no descriptor. */
export const agentDisplayName = (adapters: readonly AdapterDescriptor[], agentId: AgentId): string =>
  adapters.find((adapter) => adapter.agentId === agentId)?.displayName ?? agentId

const pathsOf = (source: SourceDescriptor, unreadablePaths: ReadonlySet<HomePath>): AgentSourcePath => ({
  sourceId: source.id,
  path: source.path,
  role: source.role,
  isUnreadable: unreadablePaths.has(source.path),
})

const groupsOf = (
  descriptor: AdapterDescriptor,
  observation: ScanResult['agents'][number] | undefined,
  unreadablePaths: ReadonlySet<HomePath>,
): AgentKindGroup[] =>
  RESOURCE_KINDS.flatMap((kind) => {
    const state = observation?.kinds[kind] ?? null
    const sources = descriptor.sources.filter((source) => source.kind === kind)
    if (sources.length === 0) return []

    const paths = sources.map((source) => pathsOf(source, unreadablePaths))
    const failed = state === 'unreadable' ? (paths.find((path) => path.isUnreadable) ?? paths[0]) : undefined

    const group: AgentKindGroup = {
      kind,
      label: RESOURCE_KIND_LABELS[kind],
      plural: RESOURCE_KIND_PLURALS[kind],
      count: observation?.counts[kind] ?? 0,
      state,
      paths,
      ...(failed === undefined ? {} : { unreadableSourceId: failed.sourceId }),
    }
    return [group]
  })

const unreadablePathsOf = (problems: readonly Problem[]): ReadonlySet<HomePath> =>
  new Set(problems.filter((problem) => problem.severity === 'kind-unavailable').map((problem) => problem.path))

/**
 * Registry order is display order. A deselected agent stays on the screen and
 * says so rather than disappearing; its counts are still the last scan's, as
 * every status on every screen is.
 */
export const deriveAgentsSurface = (
  scan: ScanResult | null,
  adapters: readonly AdapterDescriptor[],
  selection: readonly AgentId[],
): AgentsSurface => {
  const selected = new Set(selection)
  const observations = new Map((scan?.agents ?? []).map((observation) => [observation.agentId, observation]))
  const unreadablePaths = unreadablePathsOf(scan?.problems ?? [])

  const agents: AgentRow[] = [...adapters]
    .sort((left, right) => agentRank(left.agentId) - agentRank(right.agentId))
    .map((descriptor) => {
      const observation = observations.get(descriptor.agentId)
      const groups = groupsOf(descriptor, observation, unreadablePaths)

      return {
        agentId: descriptor.agentId,
        name: descriptor.displayName,
        isSelected: selected.has(descriptor.agentId),
        isAvailable: observation === undefined ? null : observation.available,
        counts: observation?.counts ?? ZERO_COUNTS,
        groups,
        unreadableGroups: groups.filter((group) => group.state === 'unreadable'),
      }
    })

  const selectedAgents = agents.filter((agent) => agent.isSelected)
  const available = selectedAgents.filter((agent) => agent.isAvailable === true).length
  const summary = {
    total: agents.length,
    selected: selection.length,
    available,
  }

  if (scan === null) return { agents, summary: { kind: 'no-scan', ...summary } }
  if (selection.length === 0) return { agents, summary: { kind: 'none-selected', ...summary } }
  if (available > 0) return { agents, summary: { kind: 'some', ...summary } }

  // A newly selected agent has no observation until the next scan lands. That
  // is unknown, not unavailable: the directory may well exist.
  if (selectedAgents.some((agent) => agent.isAvailable === null)) {
    return { agents, summary: { kind: 'awaiting-scan', ...summary } }
  }

  return { agents, summary: { kind: 'none-available', ...summary } }
}
