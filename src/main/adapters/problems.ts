import type { HomePath, Problem } from '../../shared/scan'

/** A source listed more entries than the cap allows; the kind is partial. */
export const truncatedListing = (path: HomePath, limit: number): Problem => ({
  code: 'truncated-listing',
  severity: 'kind-partial',
  path,
  message: `more than ${limit} entries; the rest were not listed`,
})

/**
 * One MCP entry the agent would silently skip. `entry` scopes the problem to
 * that key, so its siblings in the same config file stay readable and Detected.
 */
export const invalidEntry = (path: HomePath, entry: string, name: string): Problem => ({
  code: 'entry-invalid',
  severity: 'resource-broken',
  path,
  entry,
  message: `entry "${name}" does not declare a transport this agent accepts`,
})
