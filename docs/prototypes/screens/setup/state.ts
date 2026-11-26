/**
 * Setup's states: story 2's canonical eight in the order `skills-ux.md` writes
 * them, then this screen's own extras. Ids are what the states bar and the view
 * share; the facts each state says are `views.ts`.
 *
 * Six canonical states apply. Setup has no filter and writes no agent files,
 * so 5 and 8 are `N/A`. No scan, no agent selected, a source that could not be
 * read and a Broken installation are all states this screen really has.
 */
import type { StateEntry } from '../shared/state-entry'

export const CANONICAL_STATES: readonly StateEntry[] = [
  {
    id: 'scanning',
    label: '1 · Scan running',
    title:
      'Canonical 1 — the initial scan is running, with per-agent progress; Finish setup stays available.',
  },
  {
    id: 'no-scan',
    label: '2 · No scan',
    title: 'Canonical 2 — no scan has finished yet, so every count is unknown and Start scan is the only action.',
  },
  {
    id: 'nothing-found',
    label: '3 · Nothing found',
    title:
      'Canonical 3 — the scan finished and found nothing in the selected folders; zero counts and the roots that were read.',
  },
  {
    id: 'no-agents',
    label: '4 · No agents',
    title:
      'Canonical 4 — no agents are selected; Continue is blocked and the footer states why, while Skip still finishes.',
  },
  {
    id: 'filter',
    label: '5 · Filter — N/A',
    title: 'Canonical 5 — N/A: Setup has no filter. The four steps are the only order, so nothing can match nothing.',
    isNotApplicable: true,
  },
  {
    id: 'unreadable',
    label: '6 · Unreadable source',
    title:
      'Canonical 6 — one selected source could not be read; that kind is unknown, never empty, and Finish is still allowed.',
  },
  {
    id: 'broken',
    label: '7 · Broken installation',
    title:
      'Canonical 7 — one Broken skill installation is counted and explained; it does not block finishing Setup.',
  },
  {
    id: 'write',
    label: '8 · Write — N/A',
    title:
      'Canonical 8 — N/A: Setup writes no agent file. It records completion, the selection and the theme, and never deletes the index or a backup.',
    isNotApplicable: true,
  },
]

export const EXTRA_STATES: readonly StateEntry[] = [
  {
    id: 'disclosure',
    label: 'Disclosure',
    title:
      'Extra — the disclosure step before any read (F-05): every folder is named, and the notice says nothing has been read yet.',
  },
  {
    id: 'agents',
    label: 'Agent choice',
    title:
      'Extra — the ordinary agent step: four available agents selected, Copilot unavailable and unchecked with its resolved paths.',
  },
  {
    id: 'theme',
    label: 'Theme',
    title: 'Extra — the ordinary theme step: System chosen, with Light and Dark one click away and remembered.',
  },
  {
    id: 'scan-finished',
    label: 'Scan finished',
    title: 'Extra — the ordinary successful scan: real counts, and the note that nothing on disk changed.',
  },
  {
    id: 'scan-failed',
    label: 'Scan failed',
    title:
      'Extra — the scan failed. Retry scan is offered, and the three selected agents and the Dark theme are kept.',
  },
  {
    id: 'scan-cancelled',
    label: 'Scan cancelled',
    title:
      'Extra — the scan was cancelled. The last completed scan stands, nothing on disk changed, and Scan again is available.',
  },
  {
    id: 'zero-agents',
    label: 'No agents available',
    title:
      'Extra — none of the five agents was found. Finish is still available; the Dashboard explains the empty inventory.',
  },
  {
    id: 're-entry',
    label: 'Re-entry',
    title:
      'Extra — Setup run again from Settings → About. Finishing or skipping changes only the completion flag; the scan, selection, theme and backups are kept.',
  },
]

/** The selectable states; the filter and write states are the two `N/A` entries. */
export const SETUP_STATES = [
  'scanning',
  'no-scan',
  'nothing-found',
  'no-agents',
  'unreadable',
  'broken',
  'disclosure',
  'agents',
  'theme',
  'scan-finished',
  'scan-failed',
  'scan-cancelled',
  'zero-agents',
  're-entry',
] as const

export type SetupState = (typeof SETUP_STATES)[number]

export const isSetupState = (value: string): value is SetupState =>
  (SETUP_STATES as readonly string[]).includes(value)
