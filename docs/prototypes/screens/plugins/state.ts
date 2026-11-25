/**
 * The Plugins screen's states: story 2's canonical eight in the order
 * `skills-ux.md` writes them, then this screen's own extras. Ids are what the
 * states bar and the view share; the facts each state says are `views.ts`.
 *
 * Two canonical states are `N/A`. The screen has no filter, because a list of
 * bundles is short enough to read and the scope never gave it one; and it is
 * read-only, so it cannot be in a write. Nothing else is skipped: a source can
 * be unreadable and a bundle can be Broken.
 */
import type { StateEntry } from '../shared/state-entry'

export const CANONICAL_STATES: readonly StateEntry[] = [
  {
    id: 'scanning',
    label: '1 · Scan running',
    title: 'Canonical 1 — a scan is running; the list below is from the last completed scan.',
  },
  { id: 'no-scan', label: '2 · No scan', title: 'Canonical 2 — no scan has finished yet, so nothing can be listed.' },
  {
    id: 'nothing-found',
    label: '3 · Nothing found',
    title: 'Canonical 3 — the scan finished and found no plugin bundles in the folders it read.',
  },
  {
    id: 'no-agents',
    label: '4 · No agents',
    title: 'Canonical 4 — no agents are selected, so no plugin folder was read.',
  },
  {
    id: 'filter-empty',
    label: '5 · Filter — N/A',
    title: 'Canonical 5 — N/A: the Plugins screen has no filter. A list of bundles is short enough to read whole.',
    isNotApplicable: true,
  },
  {
    id: 'unreadable',
    label: '6 · Unreadable source',
    title: 'Canonical 6 — Cursor’s plugin folder could not be read; its group says the kind is unknown, not empty.',
  },
  {
    id: 'broken',
    label: '7 · Broken plugin',
    title:
      'Canonical 7 — store has no readable manifest; noop has a readable manifest and nothing inside. They are drawn together, because they are different absences.',
  },
  {
    id: 'write-failed',
    label: '8 · Write — N/A',
    title: 'Canonical 8 — N/A: plugins are read-only. Agent Hub never enables, disables or writes one.',
    isNotApplicable: true,
  },
]

export const EXTRA_STATES: readonly StateEntry[] = [
  {
    id: 'all-plugins',
    label: 'Ordinary list',
    title: 'Extra — the ordinary screen: every readable bundle, its source, and what it contains.',
  },
  {
    id: 'partial',
    label: 'Partial source',
    title: 'Extra — only part of Codex’s plugin folder was read, so its group may be missing bundles.',
  },
  {
    id: 'shadowed',
    label: 'Shadowed plugin',
    title: 'Extra — a second linear in Codex’s cache is not loaded, because a later source holds the name.',
  },
  {
    id: 'none-available',
    label: 'No agent available',
    title: 'Extra — every selected agent was looked for and none was found, so no plugin folder existed to read.',
  },
]

/** The selectable states; the two `N/A` entries are not among them. */
export const PLUGINS_STATES = [
  'scanning',
  'no-scan',
  'nothing-found',
  'no-agents',
  'unreadable',
  'broken',
  'all-plugins',
  'partial',
  'shadowed',
  'none-available',
] as const

export type PluginsState = (typeof PLUGINS_STATES)[number]

export const isPluginsState = (value: string): value is PluginsState =>
  (PLUGINS_STATES as readonly string[]).includes(value)
