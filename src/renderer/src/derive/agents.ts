import type {
  AdapterDescriptor,
  AdapterVerification,
  Capabilities,
  SourceDescriptor,
} from '../../../shared/adapters/types'
import { AGENT_IDS, agentRank, type AgentId } from '../../../shared/agents'
import type { AgentAvailability as AgentAvailabilityFact } from '../../../shared/ipc/state'
import {
  RESOURCE_KINDS,
  type HomePath,
  type Installation,
  type KindState,
  type Problem,
  type ProblemCode,
  type ProblemSeverity,
  type ResourceKind,
  type ScanResult,
  type SourceRole,
} from '../../../shared/scan'
import { problemCopy } from './problem-copy'
import { RESOURCE_KIND_PLURALS } from './resource-kinds'
import { isPathOwnedBySource } from './source-path'

/**
 * The Dashboard's availability line and the Agents screen read the same
 * derivation. Both are renderer-derived from the one pushed state
 * (`docs/architecture/ipc.md`): the scan supplies what was observed, and the
 * registry's descriptors supply the paths even for an agent that is absent or
 * was not selected.
 *
 * Availability is a property of the directory, not of a source
 * (`GLOSSARY.md`): an agent exists when any of its `rootPath` entries does
 * (`adapters.md`, rule 3). Main probes that fact on every state composition, so
 * it is known before the first scan. `null` means this state carried no fact
 * for that agent — never "not available". Selection is a separate filter and
 * never rewrites the availability fact.
 */

export interface AgentSourcePath {
  readonly sourceId: string
  readonly path: HomePath
  readonly role: SourceRole
  /** True when the scan named this exact source in a `kind-unavailable` problem. */
  readonly isUnreadable: boolean
}

/** The source the scan could not read whole, named so a screen can reveal it. */
export interface AgentKindSource {
  readonly sourceId: string
  readonly path: HomePath
  /** The problem that degraded the kind, so its code's own copy can explain it. */
  readonly problemCode: ProblemCode
}

export type AgentCapability = Capabilities[ResourceKind]

/** The Broken installations of one kind, with the sentence that explains them. */
export interface AgentKindBroken {
  readonly count: number
  readonly note: string
}

export interface AgentKindGroup {
  readonly kind: ResourceKind
  readonly plural: string
  /** What Harnspace may do with this kind for this agent. */
  readonly capability: AgentCapability
  /** Non-shadowed Installations of this kind, as the scan counted them. */
  readonly count: number
  readonly state: KindState | null
  readonly paths: readonly AgentSourcePath[]
  /** The source an `unreadable` or `partial` kind came from, when the scan named one. */
  readonly degradedSource?: AgentKindSource
  /** Non-shadowed Broken installations, counted and explained in one line. */
  readonly broken?: AgentKindBroken
  /** The read-only sentence, when the capability is read. */
  readonly readOnlyReason?: string
}

export interface AgentRow {
  readonly agentId: AgentId
  readonly name: string
  /** Whether what this adapter reads has been confirmed against the real agent. */
  readonly verification: AdapterVerification
  readonly isSelected: boolean
  /** `null` only when the state carried no live fact for this agent. */
  readonly isAvailable: boolean | null
  /** Every kind's descriptor capability, including a kind with no sources. */
  readonly capabilities: Readonly<Record<ResourceKind, AgentCapability>>
  readonly counts: Readonly<Record<ResourceKind, number>>
  readonly groups: readonly AgentKindGroup[]
}

export type AgentSummaryKind = 'no-scan' | 'none-selected' | 'awaiting-scan' | 'none-available' | 'some'

export interface AgentSummary {
  readonly kind: AgentSummaryKind
  readonly total: number
  readonly selected: number
  /** Selected agents whose live folder probe says they are available. */
  readonly available: number
}

export interface AgentsSurface {
  readonly agents: readonly AgentRow[]
  readonly summary: AgentSummary
}

export type KindDegradationState = Extract<KindState, 'unreadable' | 'partial'>

/** One selected agent's kind that the scan could not read whole. */
export interface KindDegradation {
  readonly agentId: AgentId
  readonly agentName: string
  readonly state: KindDegradationState
  /** Absent when the scan gave no problem to attribute to a source. */
  readonly sourceId?: string
  readonly path?: HomePath
  readonly problemCode?: ProblemCode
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

export const AGENT_CAPABILITY_LABELS: Readonly<Record<AgentCapability, string>> = {
  none: 'Not read',
  read: 'Read only',
  'read+write': 'Read and write',
}

export type AgentVerificationStatus = AdapterVerification['status']

export const AGENT_VERIFICATION_LABELS: Readonly<Record<AgentVerificationStatus, string>> = {
  verified: 'Verified',
  unverified: 'Unverified',
}

/** The note an unverified adapter carries; absent for a verified one. */
export const agentVerificationNote = (verification: AdapterVerification): string | undefined =>
  verification.status === 'unverified' ? verification.note : undefined

const READ_ONLY_REASONS: Readonly<Record<ResourceKind, (agentName: string) => string>> = {
  skill: (agentName) =>
    `Read-only: Harnspace has no write path for ${agentName}’s skills. It lists them and never changes them, so ${agentName} is absent from install targets and its Installation cards have no Remove… option.`,
  plugin: () =>
    'Read-only: Harnspace has no write path for plugins, so it lists these and never installs, removes or enables one.',
  mcp: () =>
    'Read-only: Harnspace has no write path for MCP, so it shows these servers and never edits this configuration.',
}

/** The sentence a read-only kind says in place, so it never looks disabled. */
export const agentReadOnlyReason = (agentName: string, kind: ResourceKind): string => READ_ONLY_REASONS[kind](agentName)

const ZERO_COUNTS: Readonly<Record<ResourceKind, number>> = { skill: 0, plugin: 0, mcp: 0 }

export const agentDescriptorOf = (
  adapters: readonly AdapterDescriptor[],
  agentId: AgentId,
): AdapterDescriptor | undefined => adapters.find((adapter) => adapter.agentId === agentId)

/** The registry in the canonical agent order, with unknown ids omitted. */
export const agentDescriptorsInOrder = (adapters: readonly AdapterDescriptor[]): readonly AdapterDescriptor[] =>
  AGENT_IDS.flatMap((agentId) => {
    const adapter = agentDescriptorOf(adapters, agentId)
    return adapter === undefined ? [] : [adapter]
  })

/** The selected agents' root folders, deduped, as a zero state lists them. */
export const selectedAgentRootFolders = (
  adapters: readonly AdapterDescriptor[],
  selection: readonly AgentId[],
): readonly HomePath[] => {
  const selected = new Set(selection)
  return [
    ...new Set(adapters.filter((adapter) => selected.has(adapter.agentId)).flatMap((adapter) => adapter.rootPath)),
  ]
}

/** The display name the registry carries, or the id when it has no descriptor. */
export const agentDisplayName = (adapters: readonly AdapterDescriptor[], agentId: AgentId): string =>
  agentDescriptorOf(adapters, agentId)?.displayName ?? agentId

/** Prose uses the product's short spelling for Copilot; rows keep the full display name. */
export const agentProseName = (adapters: readonly AdapterDescriptor[], agentId: AgentId): string => {
  const displayName = agentDisplayName(adapters, agentId)
  return agentId === 'copilot-vscode' ? 'Copilot' : displayName
}

const pathsOf = (source: SourceDescriptor, unreadablePaths: ReadonlySet<HomePath>): AgentSourcePath => ({
  sourceId: source.id,
  path: source.path,
  role: source.role,
  isUnreadable: unreadablePaths.has(source.path),
})

const problemSeverityOf = (state: KindState | null): ProblemSeverity | undefined =>
  state === 'unreadable' ? 'kind-unavailable' : state === 'partial' ? 'kind-partial' : undefined

/** The degraded kind's source, so a screen reveals the folder the scan failed on. */
const degradedSourceOf = (
  sources: readonly SourceDescriptor[],
  problems: readonly Problem[],
  state: KindState | null,
): AgentKindSource | undefined => {
  const severity = problemSeverityOf(state)
  if (severity === undefined) return undefined

  const matches = sources.flatMap((source) => {
    const problem = problems.find(
      (candidate) => candidate.severity === severity && isPathOwnedBySource(source, candidate.path),
    )
    return problem === undefined ? [] : [{ source, problem }]
  })
  // An exact path names the source itself; a subpath only says it is inside.
  const match = matches.find(({ source, problem }) => problem.path === source.path) ?? matches[0]

  return match === undefined
    ? undefined
    : { sourceId: match.source.id, path: match.source.path, problemCode: match.problem.code }
}

/**
 * Broken is a count plus one sentence: the scan saw the installation but could
 * not read it. A shadowed copy is not the copy on screen, so it never counts.
 */
const brokenOf = (
  installations: readonly Installation[],
  agentId: AgentId,
  kind: ResourceKind,
  total: number,
): AgentKindBroken | undefined => {
  const broken = installations.filter(
    (installation) =>
      installation.agentId === agentId &&
      installation.kind === kind &&
      installation.status === 'broken' &&
      installation.shadowedBy === undefined,
  )
  if (broken.length === 0) return undefined

  const brokenCopy = broken
    .map(
      (installation) =>
        `${installation.name}: ${
          installation.problem === undefined
            ? 'could not be read'
            : problemCopy(installation.problem, kind).replace(/\.$/, '')
        }`,
    )
    .join('; ')
  const other = total - broken.length
  const otherCopy = other <= 0 ? '' : other === 1 ? '; the other one was read' : `; the other ${other} were read`

  return { count: broken.length, note: `${brokenCopy}${otherCopy}.` }
}

const groupsOf = (
  descriptor: AdapterDescriptor,
  observation: ScanResult['agents'][number] | undefined,
  problems: readonly Problem[],
  unreadablePaths: ReadonlySet<HomePath>,
  installations: readonly Installation[],
): AgentKindGroup[] =>
  RESOURCE_KINDS.flatMap((kind) => {
    const state = observation?.kinds[kind] ?? null
    const sources = descriptor.sources.filter((source) => source.kind === kind)
    if (sources.length === 0) return []

    const paths = sources.map((source) => pathsOf(source, unreadablePaths))
    const degradedSource = degradedSourceOf(sources, problems, state)
    const count = observation?.counts[kind] ?? 0
    const broken = brokenOf(installations, descriptor.agentId, kind, count)
    const capability = descriptor.capabilities[kind]
    const readOnlyReason = capability === 'read' ? agentReadOnlyReason(descriptor.displayName, kind) : undefined

    const group: AgentKindGroup = {
      kind,
      plural: RESOURCE_KIND_PLURALS[kind],
      capability,
      count,
      state,
      paths,
      ...(degradedSource === undefined ? {} : { degradedSource }),
      ...(broken === undefined ? {} : { broken }),
      ...(readOnlyReason === undefined ? {} : { readOnlyReason }),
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
  availability: readonly AgentAvailabilityFact[],
): AgentsSurface => {
  const selected = new Set(selection)
  const observations = new Map((scan?.agents ?? []).map((observation) => [observation.agentId, observation]))
  const availabilityFacts = new Map(availability.map((fact) => [fact.agentId, fact.isAvailable]))
  const problems = scan?.problems ?? []
  const unreadablePaths = unreadablePathsOf(problems)
  const installations = scan?.installations ?? []

  const agents: AgentRow[] = [...adapters]
    .sort((left, right) => agentRank(left.agentId) - agentRank(right.agentId))
    .map((descriptor) => {
      const observation = observations.get(descriptor.agentId)
      const groups = groupsOf(descriptor, observation, problems, unreadablePaths, installations)

      return {
        agentId: descriptor.agentId,
        name: descriptor.displayName,
        verification: descriptor.verification,
        isSelected: selected.has(descriptor.agentId),
        isAvailable: availabilityFacts.get(descriptor.agentId) ?? null,
        capabilities: descriptor.capabilities,
        counts: observation?.counts ?? ZERO_COUNTS,
        groups,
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

  // A selected agent without a live folder fact is unknown, not unavailable:
  // the directory may well exist. Main sends all five facts, so this remains a
  // contract-gap state rather than an expected scan state.
  if (selectedAgents.some((agent) => agent.isAvailable === null)) {
    return { agents, summary: { kind: 'awaiting-scan', ...summary } }
  }

  return { agents, summary: { kind: 'none-available', ...summary } }
}

const isDegraded = (state: KindState | null): state is KindDegradationState =>
  state === 'unreadable' || state === 'partial'

/**
 * The Dashboard's per-card error state. Only a selected agent is being read, so
 * only a selected agent's degradation belongs there, and it stays with its own
 * kind: one unreadable skills source never marks plugins unreadable.
 */
export const kindDegradations = (
  surface: AgentsSurface,
): Readonly<Record<ResourceKind, readonly KindDegradation[]>> => {
  const byKind: Record<ResourceKind, KindDegradation[]> = { skill: [], plugin: [], mcp: [] }

  for (const agent of surface.agents) {
    if (!agent.isSelected) continue

    for (const group of agent.groups) {
      if (!isDegraded(group.state)) continue

      const source = group.degradedSource
      byKind[group.kind].push({
        agentId: agent.agentId,
        agentName: agent.name,
        state: group.state,
        ...(source === undefined
          ? {}
          : { sourceId: source.sourceId, path: source.path, problemCode: source.problemCode }),
      })
    }
  }

  return byKind
}
