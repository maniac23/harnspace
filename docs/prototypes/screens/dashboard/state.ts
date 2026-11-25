/**
 * The Dashboard's states: story 2's canonical eight in the order
 * `skills-ux.md` writes them, then this screen's own extras. Ids are what the
 * states bar and the view share; the copy each state says is `views.ts`.
 */
export interface StateEntry {
  readonly id: string
  readonly label: string
  readonly title: string
  /** `true` when this screen genuinely cannot be in that state. */
  readonly isNotApplicable?: true
}

export const CANONICAL_STATES: readonly StateEntry[] = [
  {
    id: 'scanning',
    label: '1 · Scan running',
    title: 'Canonical 1 — a scan is running; the previous result stands behind it.',
  },
  { id: 'no-scan', label: '2 · No scan', title: 'Canonical 2 — no scan has finished yet.' },
  { id: 'nothing-found', label: '3 · Nothing found', title: 'Canonical 3 — the scan finished and found nothing.' },
  { id: 'no-agents', label: '4 · No agents', title: 'Canonical 4 — no agents are selected.' },
  {
    id: 'filter-empty',
    label: '5 · Filter — N/A',
    title: 'Canonical 5 — N/A: the Dashboard has no filter. A filter belongs beside the list it filters.',
    isNotApplicable: true,
  },
  {
    id: 'unreadable',
    label: '6 · Unreadable source',
    title: 'Canonical 6 — a source could not be read; its count is only what was readable.',
  },
  {
    id: 'attention',
    label: '7 · Broken rows',
    title:
      'Canonical 7 — “a Broken skill is selected” has no selection here. The Dashboard’s analogue is the Broken row in its attention list.',
  },
  {
    id: 'write-failed',
    label: '8 · Write — N/A',
    title: 'Canonical 8 — N/A: the Dashboard writes nothing. It links to no sheet and starts no write.',
    isNotApplicable: true,
  },
]

export const EXTRA_STATES: readonly StateEntry[] = [
  {
    id: 'failed-scan',
    label: 'Failed scan',
    title: 'Extra — the last scan did not finish; the pinned banner names it.',
  },
  {
    id: 'awaiting-scan',
    label: 'Awaiting scan',
    title: 'Extra — the selection changed and no scan has covered it yet.',
  },
  {
    id: 'none-available',
    label: 'None available',
    title: 'Extra — every selected agent was looked for and none was found.',
  },
  {
    id: 'attention-empty',
    label: 'Empty attention',
    title: 'Extra — a normal dashboard where nothing needs attention.',
  },
  {
    id: 'attention-heavy',
    label: 'Many conditions',
    title: 'Extra — the attention list with a real home’s worth of rows.',
  },
]

/** The selectable states; the two `N/A` entries are not among them. */
export const DASHBOARD_STATES = [
  'scanning',
  'no-scan',
  'nothing-found',
  'no-agents',
  'unreadable',
  'attention',
  'failed-scan',
  'awaiting-scan',
  'none-available',
  'attention-empty',
  'attention-heavy',
] as const

export type DashboardState = (typeof DASHBOARD_STATES)[number]

export const isDashboardState = (value: string): value is DashboardState =>
  (DASHBOARD_STATES as readonly string[]).includes(value)
