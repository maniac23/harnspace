import type { AgentId } from '../../shared/agents'
import type { AppState } from '../../shared/ipc/state'
import { INSTALLATION_STATUSES, RESOURCE_KINDS, type ResourceKind } from '../../shared/scan'
import type { HomeRoot } from '../paths'
import type { JournalRecord } from '../write/journal'
import { readLogTail } from './log'
import { logPath } from './paths'

/**
 * The text `diagnostics:copySnapshot` puts on the clipboard
 * (`docs/architecture/diagnostics.md`). This module composes text and nothing
 * else: the state, the journal rows and the quarantine list arrive from main,
 * and the log tail is the only file it reads.
 *
 * The fixed order is the document's, and the 512 KB ceiling is applied by
 * trimming the tail from its front, so the header and the state summary are
 * never sacrificed to make room for log lines.
 */

export interface DiagnosticHost {
  readonly electron: string
  readonly chromium: string
  readonly node: string
  readonly macOS: string
  readonly arch: string
  readonly locale: string
  readonly isPackaged: boolean
}

export interface SnapshotInput {
  readonly appVersion: string
  readonly host: DiagnosticHost
  readonly state: AppState
  readonly home: HomeRoot
  /** The resolved `main.log`; a test points it at a fixture file. */
  readonly logFile: string
  readonly sessionId: string
  /** Only `failed` and `unresolved` rows ever reach here. */
  readonly journalFailures: readonly JournalRecord[]
  /** Database files quarantined by this launch, absolute. */
  readonly quarantinedPaths: readonly string[]
}

const MAX_SNAPSHOT_BYTES = 512 * 1024
const TAIL_LINES = 500

const KIND_LABELS: Readonly<Record<ResourceKind, string>> = {
  skill: 'skills',
  plugin: 'plugins',
  mcp: 'MCP servers',
}

const STATUS_LABELS = {
  detected: 'Detected',
  managed: 'Managed',
  drifted: 'Drifted',
  broken: 'Broken',
} as const

const displayNameOf = (state: AppState, agentId: AgentId): string =>
  state.adapters.find((adapter) => adapter.agentId === agentId)?.displayName ?? agentId

const namesOf = (state: AppState, ids: readonly AgentId[]): string =>
  ids.length === 0 ? '(none)' : ids.map((id) => displayNameOf(state, id)).join(', ')

const countKinds = (state: AppState): Record<ResourceKind, number> => {
  const counts: Record<ResourceKind, number> = { skill: 0, plugin: 0, mcp: 0 }
  for (const agent of state.scan?.agents ?? []) {
    for (const kind of RESOURCE_KINDS) counts[kind] += agent.counts[kind]
  }
  return counts
}

const countStatuses = (state: AppState): Record<(typeof INSTALLATION_STATUSES)[number], number> => {
  const counts = { detected: 0, managed: 0, drifted: 0, broken: 0 }
  for (const installation of state.scan?.installations ?? []) counts[installation.status] += 1
  return counts
}

const kindsLine = (counts: Record<ResourceKind, number>): string =>
  RESOURCE_KINDS.map((kind) => `${KIND_LABELS[kind]} ${counts[kind]}`).join(', ')

const statusLine = (counts: Record<(typeof INSTALLATION_STATUSES)[number], number>): string =>
  INSTALLATION_STATUSES.map((status) => `${STATUS_LABELS[status]} ${counts[status]}`).join(', ')

const writeLine = (record: JournalRecord): string => {
  const fields = [
    record.id,
    record.operation,
    record.agentId,
    `step=${record.failure?.step ?? 'unknown'}`,
    `created=${record.createdAt}`,
  ]
  if (record.backupId !== undefined) fields.push(`backup=${record.backupId}`)
  return fields.join(' ')
}

/**
 * Keep the newest lines that fit. Iterating from the end means the ceiling
 * removes the oldest log lines rather than the most recent failure.
 */
const fitTail = (lines: readonly string[], budget: number): string[] => {
  const kept: string[] = []
  let used = 0

  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index]
    if (line === undefined) continue
    const bytes = Buffer.byteLength(`${line}\n`, 'utf8')
    if (used + bytes > budget) break
    kept.push(line)
    used += bytes
  }

  return kept.reverse()
}

export const renderDiagnosticsSnapshot = (input: SnapshotInput): string => {
  const state = input.state
  const scan = state.scan
  const kindCounts = countKinds(state)
  const statusCounts = countStatuses(state)

  const field = (label: string, value: string): string => `${label}: ${value}`

  const header = [
    'Harnspace diagnostics',
    '=====================',
    '',
    'Header',
    '------',
    field('App version', input.appVersion),
    field('Electron', input.host.electron),
    field('Chromium', input.host.chromium),
    field('Node', input.host.node),
    field('macOS', input.host.macOS),
    field('Arch', input.host.arch),
    field('Locale', input.host.locale),
    field('Packaged', input.host.isPackaged ? 'yes' : 'no'),
    field('Theme', state.settings.theme),
    field('Setup completed', state.setupCompleted ? 'yes' : 'no'),
    field('Selected agents', namesOf(state, state.settings.agentSelection)),
    field('Log', logPath(input.logFile, input.home, 'log')),
    field('Session', input.sessionId),
    '',
    'State',
    '-----',
    ...(scan === null
      ? ['No scan has finished.']
      : scan.agents.map((agent) => {
          const label = displayNameOf(state, agent.agentId)
          return `${label}: ${agent.available ? 'available' : 'unavailable'}; ${kindsLine(agent.counts)}`
        })),
    field('Counts', kindsLine(kindCounts)),
    field('Installation statuses', statusLine(statusCounts)),
    '',
    'Last scan',
    '---------',
    ...(scan === null
      ? ['No scan has finished.']
      : [
          field('Generation', String(scan.generation)),
          field('Started', scan.startedAt),
          field('Completed', scan.completedAt),
          field('Duration', `${Math.max(0, Date.parse(scan.completedAt) - Date.parse(scan.startedAt))} ms`),
          field('Problems', String(scan.problems.length)),
        ]),
    '',
    'Writes',
    '------',
    ...(input.journalFailures.length === 0 ? ['(none)'] : input.journalFailures.map(writeLine)),
    '',
    'Storage',
    '-------',
    field(
      'Quarantined',
      input.quarantinedPaths.length === 0
        ? '(none)'
        : input.quarantinedPaths.map((path) => logPath(path, input.home, 'index')).join(', '),
    ),
    field(
      'Unusable backups',
      state.backups
        .filter((backup) => !backup.usable)
        .map((backup) => backup.id)
        .join(', ') || '(none)',
    ),
    '',
    'Log tail',
    '--------',
  ].join('\n')

  const budget = Math.max(0, MAX_SNAPSHOT_BYTES - Buffer.byteLength(`${header}\n`, 'utf8'))
  const tail = fitTail(readLogTail(input.logFile, TAIL_LINES), budget)
  const body = tail.length === 0 ? '(no log tail)' : tail.join('\n')

  return `${header}\n${body}\n`
}
