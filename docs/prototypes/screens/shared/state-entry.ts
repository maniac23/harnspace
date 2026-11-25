/**
 * One entry in a section prototype's states bar. The two pages' states differ,
 * but the bar reads them the same way, so the shape lives here rather than being
 * copied per screen (and losing `isNotApplicable` on the way).
 */
export interface StateEntry {
  readonly id: string
  readonly label: string
  readonly title: string
  /** `true` when this screen genuinely cannot be in that state. */
  readonly isNotApplicable?: true
}
