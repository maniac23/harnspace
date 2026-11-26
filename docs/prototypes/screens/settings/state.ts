/**
 * Settings' states: story 2's canonical eight in the order `skills-ux.md`
 * writes them, then this screen's own extras. Ids are what the states bar and
 * the view share; the facts each state says are `views.ts`.
 *
 * Five canonical states apply. Settings never lists skills, has no filter and
 * has no Broken skill row, so 3, 5 and 7 are `N/A`. A scan in flight, no scan,
 * no selected agents, a source that could not be read and a failed restore are
 * all states this screen really has.
 */
import type { StateEntry } from '../shared/state-entry'

export const CANONICAL_STATES: readonly StateEntry[] = [
  {
    id: 'scanning',
    label: '1 · Scan running',
    title:
      'Canonical 1 — a rescan is running; the form rows stay usable and the last completed scan’s numbers stand.',
  },
  {
    id: 'no-scan',
    label: '2 · No scan',
    title:
      'Canonical 2 — no scan has finished, so every agent is Not scanned yet; settings and backups do not wait for it.',
  },
  {
    id: 'nothing-found',
    label: '3 · Nothing found — N/A',
    title:
      'Canonical 3 — N/A: Settings never lists skills. Nothing found is drawn on Skills and on the Dashboard.',
    isNotApplicable: true,
  },
  {
    id: 'no-agents',
    label: '4 · No agents',
    title:
      'Canonical 4 — no agents are selected; the warning sits above the checkboxes that fix it, and Rescan is disabled.',
  },
  {
    id: 'filter',
    label: '5 · Filter — N/A',
    title: 'Canonical 5 — N/A: Settings has no filter. Its four sections are the only order.',
    isNotApplicable: true,
  },
  {
    id: 'unreadable',
    label: '6 · Unreadable source',
    title:
      'Canonical 6 — Cursor’s skills folder could not be read; the warning names it, and the agent row says one source is unreadable.',
  },
  {
    id: 'broken',
    label: '7 · Broken — N/A',
    title:
      'Canonical 7 — N/A: Settings shows no skill list and has no Broken row. A Broken installation is drawn on Skills and Agents.',
    isNotApplicable: true,
  },
  {
    id: 'write-failed',
    label: '8 · Restore fails',
    title:
      'Canonical 8 — a restore failed; the notice above the backup names the step that stopped, and the list keeps its place.',
  },
]

export const EXTRA_STATES: readonly StateEntry[] = [
  {
    id: 'ordinary',
    label: 'Ordinary',
    title:
      'Extra — the ordinary page: System theme, four available agents selected, Copilot unavailable, three backups.',
  },
  {
    id: 'empty-backups',
    label: 'No backups',
    title: 'Extra — no backup has been taken; the empty state carries the reason the list is empty.',
  },
  {
    id: 'pruned',
    label: 'Pruned',
    title: 'Extra — two older backups were pruned this session; the notice states what the cap really is.',
  },
  {
    id: 'unreadable-backup',
    label: 'Unreadable backup',
    title:
      'Extra — one backup’s manifest cannot be read; it stays listed as Manifest unreadable, with Reveal and Delete only.',
  },
  {
    id: 'read-only',
    label: 'Read-only agents',
    title:
      'Extra — Cursor and Copilot are the only selected agents; the section explains why their skills cannot be written.',
  },
  {
    id: 'diagnostics-copied',
    label: 'Diagnostics copied',
    title: 'Extra — Copy diagnostics succeeded; the confirmation sits beside the control.',
  },
  {
    id: 'diagnostics-failed',
    label: 'Diagnostics failed',
    title: 'Extra — the clipboard write failed; the failure is named and the action stays available.',
  },
]

/** The selectable states; Nothing found, Filter and Broken are the three `N/A` entries. */
export const SETTINGS_STATES = [
  'scanning',
  'no-scan',
  'no-agents',
  'unreadable',
  'write-failed',
  'ordinary',
  'empty-backups',
  'pruned',
  'unreadable-backup',
  'read-only',
  'diagnostics-copied',
  'diagnostics-failed',
] as const

export type SettingsState = (typeof SETTINGS_STATES)[number]

export const isSettingsState = (value: string): value is SettingsState =>
  (SETTINGS_STATES as readonly string[]).includes(value)
