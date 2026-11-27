/**
 * The Skills screen's states: story 2's canonical eight in the order
 * `skills-ux.md` writes them, then this screen's own extras. Ids are what the
 * states bar and the view share; the facts each state says are `views.ts`.
 *
 * All eight canonical states apply here — this is the screen the matrix was
 * written for — so none is marked `N/A`. The filter's state narrows the list
 * and leaves the detail pane unchanged, which is exactly what it draws.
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
    title: 'Canonical 3 — the scan finished and found no skills in the folders the selected agents read.',
  },
  {
    id: 'no-agents',
    label: '4 · No agents',
    title: 'Canonical 4 — no agents are selected, so no skill folder was read.',
  },
  {
    id: 'filter-empty',
    label: '5 · Filter matches nothing',
    title: 'Canonical 5 — the filter matches nothing; its row stays inside the list and the detail does not change.',
  },
  {
    id: 'unreadable',
    label: '6 · Unreadable source',
    title: 'Canonical 6 — Cursor’s skills folder could not be read; the strip names it above both panes.',
  },
  {
    id: 'broken',
    label: '7 · Broken skill',
    title: 'Canonical 7 — release-notes is Broken; its problem reads in the pane and the table still stands.',
  },
  {
    id: 'write-failed',
    label: '8 · Write failed',
    title: 'Canonical 8 — the write sheet stays over the split and names the step that failed.',
  },
]

export const EXTRA_STATES: readonly StateEntry[] = [
  {
    id: 'selected',
    label: 'Selected',
    title: 'Extra — the ordinary screen: one skill selected, its Installations below.',
  },
  {
    id: 'nothing-selected',
    label: 'Nothing selected',
    title: 'Extra — the first selection shape: `/skills` with nothing chosen.',
  },
  {
    id: 'stale-selection',
    label: 'Stale selection',
    title: 'Extra — the third selection shape: a skill the last scan did not find.',
  },
  {
    id: 'partial',
    label: 'Partial source',
    title: 'Extra — the strip’s other wording: a source that was only partly read.',
  },
  {
    id: 'install-targets',
    label: 'Install targets',
    title: 'Extra — step one of an install: choose the agent and see the folder it writes into.',
  },
  {
    id: 'install-preview',
    label: 'Install preview',
    title: 'Extra — the plan before it runs: target, path, contents, the target’s status and every other reader.',
  },
  {
    id: 'install-blocked',
    label: 'Install blocked',
    title: 'Extra — a conflict removes the Install button and says why there is no overwrite path.',
  },
  {
    id: 'install-running',
    label: 'Install running',
    title: 'Extra — the sheet mid-write; a write cannot be cancelled once it starts.',
  },
  {
    id: 'install-complete',
    label: 'Install complete',
    title: 'Extra — the install committed and the skill is Managed for its new agent.',
  },
  {
    id: 'remove-preview',
    label: 'Remove preview',
    title: 'Extra — every path the remove deletes, who created them, and the agents that read the folder.',
  },
  {
    id: 'remove-running',
    label: 'Remove running',
    title: 'Extra — the remove’s three journal steps, with one indeterminate indicator on the current one.',
  },
  {
    id: 'remove-failed',
    label: 'Remove failed',
    title: 'Extra — a remove that failed keeps its sheet and names the step that stopped.',
  },
  {
    id: 'remove-complete',
    label: 'Remove complete',
    title: 'Extra — the copy is gone and the note points at Settings → Backups.',
  },
  {
    id: 'palette',
    label: 'Command palette',
    title: 'Extra — the ⌘K surface over the screen: the panel, its field, the grouped results and the empty query.',
  },
]

/** The selectable states. Every canonical state is one, unlike the Dashboard's two N/A entries. */
export const SKILLS_STATES = [
  'scanning',
  'no-scan',
  'nothing-found',
  'no-agents',
  'filter-empty',
  'unreadable',
  'broken',
  'write-failed',
  'selected',
  'nothing-selected',
  'stale-selection',
  'partial',
  'install-targets',
  'install-preview',
  'install-blocked',
  'install-running',
  'install-complete',
  'remove-preview',
  'remove-running',
  'remove-failed',
  'remove-complete',
  'palette',
] as const

export type SkillsState = (typeof SKILLS_STATES)[number]

export const isSkillsState = (value: string): value is SkillsState =>
  (SKILLS_STATES as readonly string[]).includes(value)
