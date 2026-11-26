import { AGENT_IDS, type AgentId } from '../../../../src/shared/agents'
import { normaliseResourceName } from '../../../../src/shared/scan'

import {
  AGENTS,
  AGENT_NAMES,
  MCP_FIELD_LABELS,
  MCP_SERVERS,
  isMasked,
  type McpEnablement,
  type McpEntryFixture,
  type McpServerFixture,
  type McpTransport,
  type SecretValue,
} from './fixtures'
import type { McpState } from './state'

/**
 * What each state says, in one table, plus the two view builders the table and
 * the drill-down share. The builders are the agreement between the two routes:
 * one presence rule, one field order, one snippet, so a row and the page it
 * opens cannot describe different entries.
 */

export interface McpRouteFact {
  /** The normalised name, which is also the route param. */
  readonly name: string
}

export interface CopyFeedbackFact {
  /** The normalised name, so the same agent's feedback cannot follow a route change. */
  readonly name: string
  readonly agentId: AgentId
  readonly kind: 'success' | 'failure'
}

export interface UnavailableSourceFact {
  readonly agentId: AgentId
  readonly agentName: string
  readonly reason: 'unreadable' | 'partial'
}

export interface EmptyFact {
  readonly title: string
  readonly description: string
  readonly icon: 'scan' | 'agents' | 'search' | 'source'
  readonly sources?: true
  readonly action: { readonly label: string; readonly to?: string }
}

export interface McpStateFacts {
  /** The sidebar footer's freshness of the numbers on screen. */
  readonly freshness: string
  /** The fixture keys this scan produced; every other name is not on disk in this state. */
  readonly rowKeys: readonly string[]
  /** The route this scenario opens; `null` is the table. */
  readonly route: McpRouteFact | null
  /** The search the state starts with; the field owns it after that. */
  readonly filter: string
  readonly unavailable?: UnavailableSourceFact
  readonly scanning?: true
  readonly copyFeedback?: CopyFeedbackFact
  /** A copy in this state reports the audit's failure case instead of success. */
  readonly copyFails?: true
  readonly empty?: EmptyFact
}

export type McpPresence = 'present' | 'absent' | 'unknown'

export interface McpCellView {
  readonly agentId: AgentId
  readonly agentName: string
  readonly presence: McpPresence
  readonly transport?: McpTransport
  readonly problem?: string
  readonly problemDetail?: string
}

export interface McpProblemView {
  readonly agentId: AgentId
  readonly agentName: string
  readonly message: string
  readonly detail?: string
}

export interface McpRowView {
  readonly key: string
  readonly name: string
  readonly presentCount: number
  readonly cells: readonly McpCellView[]
  readonly problems: readonly McpProblemView[]
}

export interface FieldRow {
  readonly label: string
  readonly value: string
  readonly isMasked?: true
}

export interface McpEntryView {
  readonly agentId: AgentId
  readonly agentName: string
  readonly transport: McpTransport
  readonly enablement: McpEnablement
  readonly sourcePath: string
  readonly problem?: string
  readonly problemDetail?: string
  readonly fields: readonly FieldRow[]
  readonly snippet: string
  readonly hasMasked: boolean
}

export interface McpDetailView {
  readonly key: string
  readonly name: string
  readonly total: number
  readonly entries: readonly McpEntryView[]
  readonly lede: string
}

const ALL_KEYS: readonly string[] = MCP_SERVERS.map((server) => server.key)

/** An unreadable source contributes no entries; a partial one contributes what it read. */
const isEntryRead = (agentId: AgentId, unavailable: UnavailableSourceFact | undefined): boolean =>
  !(unavailable?.agentId === agentId && unavailable.reason === 'unreadable')

/** The first readable entry in registry order owns the spelling; the key is only the fallback. */
const displayName = (server: McpServerFixture, unavailable: UnavailableSourceFact | undefined): string =>
  AGENT_IDS.map((agentId) => (isEntryRead(agentId, unavailable) ? server.entries[agentId]?.name : undefined)).find(
    (name) => name !== undefined,
  ) ?? server.key

const cellFor = (
  server: McpServerFixture,
  agent: (typeof AGENTS)[number],
  unavailable: UnavailableSourceFact | undefined,
): McpCellView => {
  const entry = isEntryRead(agent.id, unavailable) ? server.entries[agent.id] : undefined

  if (entry !== undefined) {
    return {
      agentId: agent.id,
      agentName: agent.name,
      presence: 'present',
      transport: entry.transport,
      ...(entry.problem === undefined ? {} : { problem: entry.problem }),
      ...(entry.problemDetail === undefined ? {} : { problemDetail: entry.problemDetail }),
    }
  }

  return {
    agentId: agent.id,
    agentName: agent.name,
    presence: unavailable?.agentId === agent.id ? 'unknown' : 'absent',
  }
}

/** The table's rows: one per name with at least one readable entry, sorted by normalised name. */
export const buildRows = (
  rowKeys: readonly string[],
  unavailable: UnavailableSourceFact | undefined,
): readonly McpRowView[] => {
  const keys = new Set(rowKeys)

  return MCP_SERVERS.filter((server) => keys.has(server.key))
    .flatMap((server) => {
      const cells = AGENTS.map((agent) => cellFor(server, agent, unavailable))
      const present = cells.filter((cell) => cell.presence === 'present')
      if (present.length === 0) return []

      const problems = present.flatMap((cell) =>
        cell.problem === undefined
          ? []
          : [
              {
                agentId: cell.agentId,
                agentName: cell.agentName,
                message: cell.problem,
                ...(cell.problemDetail === undefined ? {} : { detail: cell.problemDetail }),
              },
            ],
      )

      return [
        {
          key: server.key,
          name: displayName(server, unavailable),
          presentCount: present.length,
          cells,
          problems,
        },
      ]
    })
    .sort((left, right) => left.key.localeCompare(right.key))
}

const maskedText = (value: SecretValue): string => (isMasked(value) ? `•••• ${value.digest}` : value)

const secretMapText = (record: Readonly<Record<string, SecretValue>>): string =>
  Object.entries(record)
    .map(([key, value]) => `${key}=${maskedText(value)}`)
    .join(', ')

const hasMaskedSecret = (record: Readonly<Record<string, SecretValue>> | undefined): boolean =>
  record !== undefined && Object.values(record).some((value) => isMasked(value))

const enablementValue = (enablement: McpEnablement): string => {
  if (enablement === 'on') return 'Enabled'
  if (enablement === 'off') return 'Disabled'
  return 'Not read'
}

export const enablementCopy = (enablement: McpEnablement): string =>
  enablement === 'unknown' ? 'Enablement not read' : enablementValue(enablement)

/** The fixed field order, each agent's own spelling, empty fields omitted. */
const fieldsFor = (agentId: AgentId, entry: McpEntryFixture): readonly FieldRow[] => {
  const labels = MCP_FIELD_LABELS[agentId]
  const fields: FieldRow[] = []

  const add = (label: string, value: string | undefined, isMaskedValue = false): void => {
    if (value === undefined || value === '') return
    fields.push({ label, value, ...(isMaskedValue ? { isMasked: true as const } : {}) })
  }

  add('transport', entry.transport)
  add(labels.rawType, entry.rawType)
  add(labels.enablement, enablementValue(entry.enablement))
  add(labels.command, entry.command)
  add(labels.args, entry.args?.join(', '))
  add(labels.cwd, entry.cwd)
  add(labels.url, entry.url)
  add(labels.env, entry.env === undefined ? undefined : secretMapText(entry.env), hasMaskedSecret(entry.env))
  add(labels.envFile, entry.envFile)
  add(labels.headers, entry.headers === undefined ? undefined : secretMapText(entry.headers), hasMaskedSecret(entry.headers))
  add('extra', entry.extra === undefined ? undefined : secretMapText(entry.extra))

  return fields
}

const snippetFor = (entry: McpEntryFixture): string => {
  const snippet: Record<string, unknown> = { transport: entry.transport }
  if (entry.rawType !== undefined) snippet.rawType = entry.rawType
  snippet.enablement = entry.enablement
  if (entry.command !== undefined) snippet.command = entry.command
  if (entry.args !== undefined) snippet.args = entry.args
  if (entry.cwd !== undefined) snippet.cwd = entry.cwd
  if (entry.url !== undefined) snippet.url = entry.url
  if (entry.env !== undefined) snippet.env = entry.env
  if (entry.envFile !== undefined) snippet.envFile = entry.envFile
  if (entry.headers !== undefined) snippet.headers = entry.headers
  if (entry.extra !== undefined) snippet.extra = entry.extra

  return JSON.stringify(snippet, null, 2)
}

const entryView = (agentId: AgentId, entry: McpEntryFixture): McpEntryView => {
  const fields = fieldsFor(agentId, entry)
  const defaultPath = AGENTS.find((agent) => agent.id === agentId)?.paths[0] ?? ''
  return {
    agentId,
    agentName: AGENT_NAMES[agentId],
    transport: entry.transport,
    enablement: entry.enablement,
    sourcePath: entry.sourcePath ?? defaultPath,
    ...(entry.problem === undefined ? {} : { problem: entry.problem }),
    ...(entry.problemDetail === undefined ? {} : { problemDetail: entry.problemDetail }),
    fields,
    snippet: snippetFor(entry),
    hasMasked: fields.some((field) => field.isMasked === true),
  }
}

/** One name's drill-down, from the same fixture and the same unreadable-source rule as the row. */
export const buildDetail = (
  key: string,
  unavailable: UnavailableSourceFact | undefined,
): McpDetailView | undefined => {
  const normalised = normaliseResourceName(key)
  const server = MCP_SERVERS.find((candidate) => candidate.key === normalised)
  if (server === undefined) return undefined

  const entries = AGENT_IDS.flatMap((agentId) => {
    if (!isEntryRead(agentId, unavailable)) return []
    const entry = server.entries[agentId]
    return entry === undefined ? [] : [entryView(agentId, entry)]
  })

  if (entries.length === 0) return undefined

  return {
    key: server.key,
    name: displayName(server, unavailable),
    total: AGENT_IDS.length,
    entries,
    lede:
      entries.length === 1
        ? 'One agent defines this name; it stands alone.'
        : 'Each entry is that agent’s own. Masks keep equal values equal across agents.',
  }
}

const RESCAN = { label: 'Rescan' } as const

export const STATE_FACTS: Readonly<Record<McpState, McpStateFacts>> = {
  table: {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: ALL_KEYS,
    route: null,
    filter: '',
  },
  scanning: {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: ALL_KEYS,
    route: null,
    filter: '',
    scanning: true,
  },
  'no-scan': {
    freshness: 'No scan has finished yet',
    rowKeys: [],
    route: null,
    filter: '',
    empty: {
      title: 'No scan yet',
      description: 'MCP servers arrive with the first scan. Nothing has been read yet.',
      icon: 'scan',
      action: RESCAN,
    },
  },
  'nothing-found': {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: [],
    route: null,
    filter: '',
    empty: {
      title: 'No MCP servers found',
      description: 'The scan checked these configuration files and found no servers:',
      icon: 'search',
      sources: true,
      action: RESCAN,
    },
  },
  'no-agents': {
    freshness: 'No agents selected',
    rowKeys: [],
    route: null,
    filter: '',
    empty: {
      title: 'No agents are selected',
      description:
        'Agent Hub reads only the agents you select, so no MCP configuration was looked at. Select at least one agent, and the next scan fills this table in.',
      icon: 'agents',
      action: { label: 'Settings → Agents', to: '/settings/agents' },
    },
  },
  'no-source': {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: [],
    route: null,
    filter: '',
    empty: {
      title: 'No MCP source could be read',
      description:
        'The scan could not read any selected agent’s MCP configuration. Check that these files exist and are readable, then rescan:',
      icon: 'source',
      sources: true,
      action: RESCAN,
    },
  },
  'filter-empty': {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: ALL_KEYS,
    // The filter hides rows; it never changes what a cell means.
    route: null,
    filter: 'terraform',
  },
  'no-scan-detail': {
    freshness: 'No scan has finished yet',
    rowKeys: [],
    route: { name: 'github' },
    filter: '',
    empty: {
      title: 'No scan yet',
      description: 'No scan has finished yet, so there is no server entry to show.',
      icon: 'scan',
      action: RESCAN,
    },
  },
  unreadable: {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: ALL_KEYS,
    route: null,
    filter: '',
    unavailable: { agentId: 'cursor', agentName: AGENT_NAMES.cursor, reason: 'unreadable' },
  },
  broken: {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: ALL_KEYS,
    route: { name: 'sentry' },
    filter: '',
  },
  filtered: {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: ALL_KEYS,
    // Hiding rows, not rewriting them: GitHub's four cells still read as they did.
    route: null,
    filter: 'git',
  },
  drilldown: {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: ALL_KEYS,
    route: { name: 'github' },
    filter: '',
  },
  copied: {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: ALL_KEYS,
    route: { name: 'github' },
    filter: '',
    copyFeedback: { name: 'github', agentId: 'claude-code', kind: 'success' },
  },
  'copy-failed': {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: ALL_KEYS,
    route: { name: 'github' },
    filter: '',
    copyFeedback: { name: 'github', agentId: 'claude-code', kind: 'failure' },
    copyFails: true,
  },
  partial: {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: ALL_KEYS,
    route: null,
    filter: '',
    unavailable: { agentId: 'codex', agentName: AGENT_NAMES.codex, reason: 'partial' },
  },
  standalone: {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: ALL_KEYS,
    route: { name: 'stripe' },
    filter: '',
  },
  'unknown-name': {
    freshness: 'Scanned 2 minutes ago',
    rowKeys: ALL_KEYS,
    route: { name: 'not-configured' },
    filter: '',
  },
}

/** The bar state a direct drill-down URL opens in; an unknown name still gets a detail route. */
export const stateForRoute = (name: string): McpState => {
  const match = (Object.keys(STATE_FACTS) as McpState[]).find(
    (id) => STATE_FACTS[id].route?.name === name,
  )
  return match ?? 'drilldown'
}
