import type { AdapterDescriptor } from '../../../shared/adapters/types'
import { agentRank, type AgentId } from '../../../shared/agents'
import {
  isMcpValue,
  isVscodeMcpShape,
  MCP_FIELD_LABELS,
  MCP_SNIPPET_FIELD_ORDER,
  MCP_VSCODE_FIELD_LABELS,
  mcpSnippetJson,
  type ExtraValue,
  type McpEnablement,
  type McpFieldLabels,
  type McpServerEntry,
  type McpValue,
  type Transport,
} from '../../../shared/mcp'
import {
  normaliseResourceName,
  type HomePath,
  type Installation,
  type KindState,
  type ParsedResource,
  type Problem,
  type ScanResult,
} from '../../../shared/scan'
import { agentDisplayName } from './agents'
import { problemCopy } from './problem-copy'
import { precedencePathOf } from './shadowed'

/**
 * The MCP section's own derivation (`docs/product/mcp-ux.md`): one row per
 * trimmed, case-insensitive name, one cell per selected agent, and a
 * drill-down made of one panel per present agent. It reads only the one pushed
 * `AppState`, so no channel is asked per row (`docs/architecture/ipc.md`).
 *
 * A row is a name, not a server: no identity is persisted, and the display
 * spelling is the first agent's in registry order (`docs/architecture/mcp.md`).
 * An entry the agent would skip is a live row with a Broken cell; a shadowed
 * copy does not become a second row, because it is not the entry its agent
 * loads, but its drill-down panel names the copy that takes precedence.
 */

export type McpPresence = 'present' | 'absent' | 'unknown'

export interface McpColumn {
  readonly agentId: AgentId
  readonly agentName: string
  readonly kindState: KindState
}

export interface McpCell {
  readonly agentId: AgentId
  readonly agentName: string
  readonly presence: McpPresence
  readonly transport?: Transport
  readonly isBroken: boolean
  readonly problem?: Problem
  /** Present only when `presence` is `present`: the entry the drill-down shows. */
  readonly entry?: McpServerEntry
  /** The name the agent's own file used, which Copy as JSON keys on. */
  readonly entryName?: string
  readonly sourceId?: string
}

export interface McpRowProblem {
  readonly agentId: AgentId
  readonly agentName: string
  readonly message: string
}

export type McpHealth = 'healthy' | 'broken' | 'unknown'

export interface McpRow {
  /** The normalised name: the group key, the sort key and the route param. */
  readonly key: string
  /** The display spelling of the first agent in registry order. */
  readonly name: string
  /** Non-shadowed entries across the selected agents. */
  readonly presentCount: number
  /** `unknown` while a column could not be read; never `healthy` on a guess. */
  readonly health: McpHealth
  readonly cells: readonly McpCell[]
  readonly problems: readonly McpRowProblem[]
}

export interface McpSource {
  readonly agentId: AgentId
  readonly agentName: string
  readonly sourceId: string
  readonly path: HomePath
  readonly kindState: KindState
}

export interface McpWarning {
  readonly source: McpSource
  readonly reason: 'unreadable' | 'partial'
}

export type McpSurface =
  | { readonly kind: 'no-scan' }
  | { readonly kind: 'no-agents' }
  | {
      readonly kind: 'rows'
      readonly columns: readonly McpColumn[]
      readonly rows: readonly McpRow[]
      readonly warnings: readonly McpWarning[]
    }
  | {
      readonly kind: 'empty'
      readonly sources: readonly McpSource[]
      readonly warnings: readonly McpWarning[]
    }

export interface McpField {
  /** The agent's own spelling, from `mcp.md`'s label table. */
  readonly label: string
  readonly value: string
  readonly isMasked: boolean
}

export interface McpShadowedCopy {
  /** The source that loses precedence. */
  readonly sourceId: string
  readonly path: HomePath
  /** The path of the copy that takes precedence, when the scan holds it. */
  readonly precedencePath?: HomePath
}

export interface McpEntryView {
  readonly agentId: AgentId
  readonly agentName: string
  /** The name the agent's own file used; the `mcp:copyJson` identity. */
  readonly name: string
  readonly sourceId: string
  readonly transport: Transport
  readonly enablement: McpEnablement
  readonly isBroken: boolean
  /** The adapter's `mcpView` capability: no snippet and no Copy without it. */
  readonly canShowSnippet: boolean
  readonly problem?: Problem
  readonly fields: readonly McpField[]
  /** The normalised entry as JSON, fixed field order, masked values intact. */
  readonly snippet: string
  /** Same-agent copies this entry hides; they have no panel or action of their own. */
  readonly shadowedCopies: readonly McpShadowedCopy[]
}

export interface McpDetail {
  readonly key: string
  readonly name: string
  readonly agents: number
  readonly total: number
  readonly entries: readonly McpEntryView[]
}

/** An agent whose kind was not read whole cannot claim an entry is absent. */
const isUnknownKind = (state: KindState): boolean =>
  state === 'unavailable' || state === 'unreadable' || state === 'partial'

const isWarningState = (state: KindState): state is McpWarning['reason'] =>
  state === 'unreadable' || state === 'partial'

const byKey = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0)

/** Broken outranks every other status, and an entry's own problem is the same fact. */
const isBrokenInstallation = (installation: Installation): boolean =>
  installation.status === 'broken' || installation.problem !== undefined

/** The resource identity for an MCP entry: one file holds many, so the name is part of it. */
const resourceKey = (agentId: AgentId, sourceId: string, path: HomePath, name: string): string =>
  `${agentId}\0${sourceId}\0${path}\0${name}`

const mcpResources = (scan: ScanResult): ReadonlyMap<string, ParsedResource> => {
  const resources = new Map<string, ParsedResource>()
  for (const resource of scan.resources) {
    if (resource.kind !== 'mcp') continue
    resources.set(resourceKey(resource.agentId, resource.sourceId, resource.path, resource.name), resource)
  }
  return resources
}

const cellOf = (
  installation: Installation | undefined,
  column: McpColumn,
  resources: ReadonlyMap<string, ParsedResource>,
): McpCell => {
  const base = { agentId: column.agentId, agentName: column.agentName }

  if (installation === undefined) {
    return isUnknownKind(column.kindState)
      ? { ...base, presence: 'unknown', isBroken: false }
      : { ...base, presence: 'absent', isBroken: false }
  }

  const resource = resources.get(
    resourceKey(installation.agentId, installation.sourceId, installation.resourcePath, installation.name),
  )
  const entry = resource?.mcp
  const isBroken = isBrokenInstallation(installation)

  return {
    ...base,
    presence: 'present',
    ...(entry === undefined ? {} : { transport: entry.transport, entry }),
    isBroken,
    ...(installation.problem === undefined ? {} : { problem: installation.problem }),
    entryName: installation.name,
    sourceId: installation.sourceId,
  }
}

const rowOf = (
  key: string,
  group: readonly Installation[],
  columns: readonly McpColumn[],
  resources: ReadonlyMap<string, ParsedResource>,
): McpRow => {
  const byAgent = new Map(group.map((installation) => [installation.agentId, installation]))
  const cells = columns.map((column) => cellOf(byAgent.get(column.agentId), column, resources))
  const present = cells.filter((cell) => cell.presence === 'present')
  const problems = present.flatMap((cell) =>
    cell.problem === undefined
      ? []
      : [{ agentId: cell.agentId, agentName: cell.agentName, message: problemCopy(cell.problem, 'mcp') }],
  )
  const hasUnreadColumn = columns.some((column) => isUnknownKind(column.kindState))

  return {
    key,
    name: present[0]?.entryName ?? group[0]?.name ?? key,
    presentCount: present.length,
    health: problems.length > 0 ? 'broken' : hasUnreadColumn ? 'unknown' : 'healthy',
    cells,
    problems,
  }
}

const ownsPath = (source: { readonly path: HomePath }, problemPath: HomePath): boolean =>
  problemPath === source.path || problemPath.startsWith(`${source.path}/`)

/**
 * One agent whose MCP kind is unknown contributes one strip, not one per source:
 * Copilot declares two MCP files and OpenCode four, and two identical sentences
 * about the same agent are noise. The scan's own problem names the file that
 * failed when it named one; otherwise the first source stands for the kind.
 */
const warningSourceOf = (
  descriptor: AdapterDescriptor,
  observation: ScanResult['agents'][number],
  agentName: string,
  problems: readonly Problem[],
): McpSource | null => {
  const sources = descriptor.sources.filter((source) => source.kind === 'mcp')
  const failed = sources.find((source) =>
    problems.some((problem) => problem.severity === 'kind-unavailable' && ownsPath(source, problem.path)),
  )
  const source = failed ?? sources[0]
  if (source === undefined) return null

  return {
    agentId: observation.agentId,
    agentName,
    sourceId: source.id,
    path: source.path,
    kindState: observation.kinds.mcp,
  }
}

const sourcesOf = (
  scan: ScanResult,
  adapters: readonly AdapterDescriptor[],
): { columns: McpColumn[]; sources: McpSource[]; warnings: McpWarning[] } => {
  const columns: McpColumn[] = []
  const sources: McpSource[] = []
  const warnings: McpWarning[] = []

  for (const observation of scan.agents) {
    const descriptor = adapters.find((candidate) => candidate.agentId === observation.agentId)
    if (descriptor === undefined || descriptor.capabilities.mcp !== 'read') continue

    const agentName = agentDisplayName(adapters, observation.agentId)
    const kindState = observation.kinds.mcp
    columns.push({ agentId: observation.agentId, agentName, kindState })

    // An unavailable agent has no source to name: the folder does not exist, so
    // there is no file the empty state could point at (`adapters.md`).
    if (!observation.available) continue

    for (const source of descriptor.sources.filter((candidate) => candidate.kind === 'mcp')) {
      sources.push({
        agentId: observation.agentId,
        agentName,
        sourceId: source.id,
        path: source.path,
        kindState,
      })
    }

    if (isWarningState(kindState)) {
      const warning = warningSourceOf(descriptor, observation, agentName, scan.problems)
      if (warning !== null) warnings.push({ source: warning, reason: kindState })
    }
  }

  // The scan reports agents in whatever order it finished them; the table's
  // one order is the registry's (`mcp-ux.md`). It also makes the first present
  // cell the display spelling, so a scan cannot rename a row between passes.
  columns.sort((left, right) => agentRank(left.agentId) - agentRank(right.agentId))

  return { columns, sources, warnings }
}

/**
 * The table, keyed by normalised name. A name only one agent holds is a row;
 * absent and unknown are different cells, and a Broken entry is still drawn.
 */
export const deriveMcpSurface = (scan: ScanResult | null, adapters: readonly AdapterDescriptor[]): McpSurface => {
  if (scan === null) return { kind: 'no-scan' }
  if (scan.agents.length === 0) return { kind: 'no-agents' }

  const { columns, sources, warnings } = sourcesOf(scan, adapters)
  const resources = mcpResources(scan)

  const groups = new Map<string, Installation[]>()
  for (const installation of scan.installations) {
    if (installation.kind !== 'mcp' || installation.shadowedBy !== undefined) continue
    const key = normaliseResourceName(installation.name)
    const group = groups.get(key)
    if (group === undefined) groups.set(key, [installation])
    else group.push(installation)
  }

  const rows = [...groups]
    .map(([key, group]) => rowOf(key, group, columns, resources))
    .sort((left, right) => byKey(left.key, right.key))

  return rows.length > 0 ? { kind: 'rows', columns, rows, warnings } : { kind: 'empty', sources, warnings }
}

const labelsFor = (adapters: readonly AdapterDescriptor[], agentId: AgentId, sourceId: string): McpFieldLabels => {
  const descriptor = adapters.find((candidate) => candidate.agentId === agentId)
  const source = descriptor?.sources.find((candidate) => candidate.id === sourceId)
  return source !== undefined && isVscodeMcpShape(source) ? MCP_VSCODE_FIELD_LABELS : MCP_FIELD_LABELS[agentId]
}

const maskedText = (value: McpValue): string => (value.kind === 'masked' ? `•••• ${value.digest}` : value.value)

const recordText = (record: Readonly<Record<string, McpValue>>): string =>
  Object.entries(record)
    .map(([key, value]) => `${key}=${maskedText(value)}`)
    .join(' · ')

const extraText = (value: ExtraValue): string => {
  if (isMcpValue(value)) return maskedText(value)
  if (Array.isArray(value)) return `[${value.map(extraText).join(', ')}]`
  if (value !== null && typeof value === 'object') {
    return `{ ${Object.entries(value)
      .map(([key, child]) => `${key}: ${extraText(child)}`)
      .join(', ')} }`
  }
  return String(value)
}

const hasMask = (value: ExtraValue): boolean => {
  if (isMcpValue(value)) return value.kind === 'masked'
  if (Array.isArray(value)) return value.some(hasMask)
  if (value !== null && typeof value === 'object') return Object.values(value).some(hasMask)
  return false
}

const fieldsOf = (entry: McpServerEntry, labels: McpFieldLabels): McpField[] =>
  MCP_SNIPPET_FIELD_ORDER.flatMap((field) => {
    const label = field === 'transport' || field === 'extra' ? field : labels[field]

    switch (field) {
      case 'transport':
        return [{ label, value: entry.transport, isMasked: false }]
      case 'enablement':
        return [{ label, value: entry.enablement, isMasked: false }]
      case 'args':
        return entry.args === undefined || entry.args.length === 0
          ? []
          : [{ label, value: entry.args.join(' '), isMasked: false }]
      case 'env':
      case 'headers': {
        const record = entry[field]
        if (record === undefined || Object.keys(record).length === 0) return []
        return [
          {
            label,
            value: recordText(record),
            isMasked: Object.values(record).some((value) => value.kind === 'masked'),
          },
        ]
      }
      case 'extra':
        return entry.extra === undefined || Object.keys(entry.extra).length === 0
          ? []
          : [
              {
                label,
                value: Object.entries(entry.extra)
                  .map(([key, value]) => `${key}: ${extraText(value)}`)
                  .join(' · '),
                isMasked: Object.values(entry.extra).some(hasMask),
              },
            ]
      default: {
        const value = entry[field]
        return value === undefined ? [] : [{ label, value, isMasked: false }]
      }
    }
  })

/**
 * One name's drill-down: the same non-shadowed Installations the row counts, in
 * registry order. An absent agent has nothing to show, so it gets no panel; a
 * shadowed copy belongs to the panel that hides it and is named there, because
 * the copy is real on disk even though the read-only screen cannot act on it.
 */
export const deriveMcpDetail = (
  scan: ScanResult | null,
  key: string,
  adapters: readonly AdapterDescriptor[],
): McpDetail | undefined => {
  if (scan === null) return undefined

  const matching = scan.installations.filter(
    (installation) => installation.kind === 'mcp' && normaliseResourceName(installation.name) === key,
  )
  const installations = matching
    .filter((installation) => installation.shadowedBy === undefined)
    .sort((left, right) => agentRank(left.agentId) - agentRank(right.agentId))
  if (installations.length === 0) return undefined

  const shadowedCopiesOf = (installation: Installation): McpShadowedCopy[] =>
    matching
      .filter(
        (candidate) => candidate.agentId === installation.agentId && candidate.shadowedBy === installation.sourceId,
      )
      .map((candidate) => {
        const precedencePath = precedencePathOf(candidate, matching)
        return {
          sourceId: candidate.sourceId,
          path: candidate.resourcePath,
          ...(precedencePath === undefined ? {} : { precedencePath }),
        }
      })

  const resources = mcpResources(scan)
  const entries: McpEntryView[] = []

  for (const installation of installations) {
    const resource = resources.get(
      resourceKey(installation.agentId, installation.sourceId, installation.resourcePath, installation.name),
    )
    const entry = resource?.mcp
    if (entry === undefined) continue

    const descriptor = adapters.find((candidate) => candidate.agentId === installation.agentId)

    entries.push({
      agentId: installation.agentId,
      agentName: agentDisplayName(adapters, installation.agentId),
      name: installation.name,
      sourceId: installation.sourceId,
      transport: entry.transport,
      enablement: entry.enablement,
      isBroken: isBrokenInstallation(installation),
      canShowSnippet: descriptor?.capabilities.mcpView === 'snippet',
      ...(installation.problem === undefined ? {} : { problem: installation.problem }),
      fields: fieldsOf(entry, labelsFor(adapters, installation.agentId, installation.sourceId)),
      snippet: mcpSnippetJson(entry),
      shadowedCopies: shadowedCopiesOf(installation),
    })
  }

  if (entries.length === 0) return undefined

  return {
    key,
    name: installations[0]?.name ?? key,
    agents: entries.length,
    total: scan.agents.length,
    entries,
  }
}
