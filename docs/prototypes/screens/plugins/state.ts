/**
 * The Plugins screen's states: story 2's canonical eight in the order
 * `skills-ux.md` writes them, then this screen's own extras. Ids are what the
 * states bar and the view share; the facts each state says are `views.ts`.
 *
 * Seven canonical states apply. A write cannot happen here, so only state 8 is
 * `N/A`; the filter, the unreadable source and the Broken plugin are all parts
 * of this screen.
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
    label: '5 · Filter matches nothing',
    title: 'Canonical 5 — the filter matches nothing; the list says so and the detail keeps its plugin.',
  },
  {
    id: 'unreadable',
    label: '6 · Unreadable source',
    title: 'Canonical 6 — Cursor’s plugin folder could not be read; the strip names it above both panes.',
  },
  {
    id: 'broken',
    label: '7 · Broken plugin',
    title:
      'Canonical 7 — store has no readable manifest and is selected; noop sits beside it in the list with a readable manifest and nothing inside.',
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
    id: 'selected',
    label: 'Selected',
    title: 'Extra — the ordinary screen: superpowers selected, its details and manifest below.',
  },
  {
    id: 'nothing-selected',
    label: 'Nothing selected',
    title: 'Extra — the first selection shape: `/plugins` with nothing chosen.',
  },
  {
    id: 'stale-selection',
    label: 'Stale selection',
    title: 'Extra — the third selection shape: a plugin the last scan did not find.',
  },
  {
    id: 'empty-selected',
    label: 'Empty plugin selected',
    title: 'Extra — noop has a readable manifest and nothing inside; its detail says so.',
  },
  {
    id: 'summary-detail',
    label: 'Summary detail',
    title: 'Extra — OpenCode’s module: a name and a location, with no manifest to preview.',
  },
  {
    id: 'long-description',
    label: 'Long description',
    title: 'Extra — engineering-handbook: the list clamps the description and the detail wraps it whole.',
  },
  {
    id: 'partial',
    label: 'Partial source',
    title: 'Extra — only part of Codex’s plugin folder was read, so the strip says the list may be missing bundles.',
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

/** The selectable states; the write state is the only `N/A` entry. */
export const PLUGINS_STATES = [
  'scanning',
  'no-scan',
  'nothing-found',
  'no-agents',
  'filter-empty',
  'unreadable',
  'broken',
  'selected',
  'nothing-selected',
  'stale-selection',
  'empty-selected',
  'summary-detail',
  'long-description',
  'partial',
  'shadowed',
  'none-available',
] as const

export type PluginsState = (typeof PLUGINS_STATES)[number]

export const isPluginsState = (value: string): value is PluginsState =>
  (PLUGINS_STATES as readonly string[]).includes(value)
