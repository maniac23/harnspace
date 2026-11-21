import type { HomePath, Problem } from '../../shared/scan'

/** A source listed more entries than the cap allows; the kind is partial. */
export const truncatedListing = (path: HomePath, limit: number): Problem => ({
  code: 'truncated-listing',
  severity: 'kind-partial',
  path,
  message: `more than ${limit} entries; the rest were not listed`,
})
