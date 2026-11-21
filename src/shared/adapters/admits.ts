import type { Capabilities } from './types'

/**
 * `adapters.md`'s capability → affordance table, as the one function every
 * screen calls. An affordance is decided here or not at all: no screen may test
 * an agent id, a path or a file's existence to decide what to offer.
 *
 * Reveal is deliberately absent. It is a runtime fact — the path exists — never
 * a capability, so including it would let this table contradict the matrix.
 */

export const AFFORDANCES = [
  'install-skill',
  'remove-skill',
  'plugin-detail',
  'plugin-manifest',
  'mcp-snippet',
  'mcp-copy-json',
] as const

export type Affordance = (typeof AFFORDANCES)[number]

export const admits = (capabilities: Capabilities, affordance: Affordance): boolean => {
  switch (affordance) {
    case 'install-skill':
    case 'remove-skill':
      return capabilities.skill === 'read+write'
    case 'plugin-detail':
      return capabilities.plugin === 'read'
    // A full manifest shows name, version and description; summary shows name
    // and location only, which is why this is a separate affordance.
    case 'plugin-manifest':
      return capabilities.pluginDetail === 'full'
    case 'mcp-snippet':
    case 'mcp-copy-json':
      return capabilities.mcpView === 'snippet'
  }
}
