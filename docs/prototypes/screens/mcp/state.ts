/**
 * The MCP screen's states: story 2's canonical eight in the order
 * `skills-ux.md` writes them, then this screen's own extras. Ids are what the
 * states bar and the view share; the facts each state says are `views.ts`.
 *
 * Seven canonical states apply. MCP is read-only, so only state 8 is `N/A`.
 * The filter is this issue's addition to the screen; state 5 is therefore real
 * rather than N/A. The Broken state opens the drill-down, where the problem is
 * legible, while the ordinary table still marks the row.
 */
import type { StateEntry } from '../shared/state-entry'

export const CANONICAL_STATES: readonly StateEntry[] = [
  {
    id: 'scanning',
    label: '1 · Scan running',
    title: 'Canonical 1 — a scan is running; the table below is from the last completed scan.',
  },
  { id: 'no-scan', label: '2 · No scan', title: 'Canonical 2 — no scan has finished yet, so nothing is listed.' },
  {
    id: 'nothing-found',
    label: '3 · Nothing found',
    title: 'Canonical 3 — the scan finished and found no MCP entries in the configuration files it read.',
  },
  {
    id: 'no-agents',
    label: '4 · No agents',
    title: 'Canonical 4 — no agents are selected, so no MCP configuration was read.',
  },
  {
    id: 'filter-empty',
    label: '5 · Filter matches nothing',
    title: 'Canonical 5 — the filter matches no server; rows are hidden, and every cell keeps its meaning.',
  },
  {
    id: 'unreadable',
    label: '6 · Unreadable source',
    title:
      'Canonical 6 — Cursor’s MCP configuration could not be read; its whole column is Unknown, said once above the table.',
  },
  {
    id: 'broken',
    label: '7 · Broken entry',
    title:
      'Canonical 7 — Sentry selected: Claude Code’s url with no type is Broken, while Codex’s same URL reads as http.',
  },
  {
    id: 'write-failed',
    label: '8 · Write — N/A',
    title: 'Canonical 8 — N/A: MCP is read-only. Harnspace never enables, disables or writes an entry.',
    isNotApplicable: true,
  },
]

export const EXTRA_STATES: readonly StateEntry[] = [
  {
    id: 'table',
    label: 'All servers',
    title: 'Extra — the ordinary table: six names, three presence states and two Broken entries.',
  },
  {
    id: 'filtered',
    label: 'Filtered',
    title: 'Extra — a filter that matches one row: GitHub keeps its four transports while the other rows are hidden.',
  },
  {
    id: 'drilldown',
    label: 'Drill-down',
    title: 'Extra — GitHub from four agents, each with its own labels, masks and JSON snippet.',
  },
  {
    id: 'no-scan-detail',
    label: 'No scan, drill-down',
    title: 'Extra — the drill-down before the first scan says there is nothing to drill into.',
  },
  {
    id: 'copied',
    label: 'Copied',
    title: 'Extra — copy succeeded: the panel says “Copied — values masked” until the next copy or route.',
  },
  {
    id: 'copy-failed',
    label: 'Copy failed',
    title:
      'Extra — copy failed: the panel reports it inline instead of staying silent (F-09). Nothing was written.',
  },
  {
    id: 'partial',
    label: 'Partial source',
    title: 'Extra — only part of Codex’s configuration was read, so its column is Partial and may be missing entries.',
  },
  {
    id: 'no-source',
    label: 'No source readable',
    title:
      'Extra — every selected agent’s MCP configuration failed to read; the screen says so once instead of drawing five empty columns.',
  },
  {
    id: 'standalone',
    label: 'Standalone',
    title: 'Extra — Stripe is held by one agent only; the masked Authorization header keeps its digest.',
  },
  {
    id: 'unknown-name',
    label: 'Unknown name',
    title: 'Extra — the route names a server the scan did not find, so the drill-down lands on NotFound.',
  },
]

/** The selectable states; the write state is the only `N/A` entry. */
export const MCP_STATES = [
  'scanning',
  'no-scan',
  'nothing-found',
  'no-agents',
  'filter-empty',
  'unreadable',
  'broken',
  'table',
  'filtered',
  'drilldown',
  'no-scan-detail',
  'copied',
  'copy-failed',
  'partial',
  'no-source',
  'standalone',
  'unknown-name',
] as const

export type McpState = (typeof MCP_STATES)[number]

export const isMcpState = (value: string): value is McpState => (MCP_STATES as readonly string[]).includes(value)
