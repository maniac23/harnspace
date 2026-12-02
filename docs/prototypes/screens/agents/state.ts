/**
 * The Agents screen's states: story 2's canonical eight in the order
 * `skills-ux.md` writes them, then this screen's own extras. Ids are what the
 * states bar and the view share; the facts each state says are `views.ts`.
 *
 * Six canonical states apply. This screen has no filter — registry order is the
 * only order — and nothing on it can be written, so 5 and 8 are `N/A`. No scan,
 * no selection, a source that could not be read and a Broken installation are
 * all states this screen really has.
 */
import type { StateEntry } from '../shared/state-entry'

export const CANONICAL_STATES: readonly StateEntry[] = [
  {
    id: 'scanning',
    label: '1 · Scan running',
    title: 'Canonical 1 — a scan is running; every card keeps the last completed scan’s counts and availability.',
  },
  {
    id: 'no-scan',
    label: '2 · No scan',
    title: 'Canonical 2 — no scan has finished, so every agent is Not scanned yet and every count is a dash.',
  },
  {
    id: 'nothing-found',
    label: '3 · Nothing found',
    title: 'Canonical 3 — the scan finished and none of the selected agents exist at their usual folders on this Mac.',
  },
  {
    id: 'no-agents',
    label: '4 · No agents',
    title: 'Canonical 4 — no agents are selected; the cards stay and say Not selected, and the panel points at Settings → Agents.',
  },
  {
    id: 'filter',
    label: '5 · Filter — N/A',
    title: 'Canonical 5 — N/A: the Agents screen has no filter. Registry order is the only order, so nothing can match nothing.',
    isNotApplicable: true,
  },
  {
    id: 'unreadable',
    label: '6 · Unreadable source',
    title:
      'Canonical 6 — Cursor’s own skills folder could not be read. That kind is unknown, not empty, and its count is what the scan could read.',
  },
  {
    id: 'broken',
    label: '7 · Broken installation',
    title: 'Canonical 7 — Claude Code has one Broken skill installation; the card counts it and says why in one line.',
  },
  {
    id: 'write',
    label: '8 · Write — N/A',
    title: 'Canonical 8 — N/A: nothing on this screen is writable. Capability says what Harnspace may read, never what it can change here.',
    isNotApplicable: true,
  },
]

export const EXTRA_STATES: readonly StateEntry[] = [
  {
    id: 'ordinary',
    label: 'Ordinary',
    title:
      'Extra — an ordinary scan: three agents available, Cursor selected after the scan so Not scanned yet, Copilot Not available, all on one screen.',
  },
  {
    id: 'not-selected',
    label: 'Partly selected',
    title: 'Extra — Codex and Cursor are deselected. They keep the last scan’s counts and say Not selected.',
  },
  {
    id: 'awaiting-scan',
    label: 'Awaiting scan',
    title: 'Extra — every selected agent was only just chosen, so each is Not scanned yet; unknown, never unavailable.',
  },
  {
    id: 'partial',
    label: 'Partly read source',
    title: 'Extra — only part of Codex’s plugin cache was read, so its count may be missing bundles.',
  },
  {
    id: 'read-only',
    label: 'Read-only agents',
    title:
      'Extra — Cursor and Copilot are available, so their skill rows join every card’s plugin and MCP rows in saying Read only and why, while everything stays at full strength.',
  },
  {
    id: 'compat-sources',
    label: 'Shared compatibility',
    title:
      'Extra — OpenCode, Cursor and Copilot all read `~/.claude/skills` and `~/.agents/skills`; each card lists the same folders as compat sources.',
  },
]

/** The selectable states; the filter and write states are the two `N/A` entries. */
export const AGENTS_STATES = [
  'scanning',
  'no-scan',
  'nothing-found',
  'no-agents',
  'unreadable',
  'broken',
  'ordinary',
  'not-selected',
  'awaiting-scan',
  'partial',
  'read-only',
  'compat-sources',
] as const

export type AgentsState = (typeof AGENTS_STATES)[number]

export const isAgentsState = (value: string): value is AgentsState =>
  (AGENTS_STATES as readonly string[]).includes(value)
