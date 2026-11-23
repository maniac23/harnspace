import { describe, expect, it } from 'vitest'

import { admits } from '../../src/shared/adapters/admits'
import type { Capabilities } from '../../src/shared/adapters/types'
import { adapters } from '../../src/main/adapters/registry'

/**
 * The matrix in `adapters.md` says which affordance each capability grants.
 * Every screen asks `admits`, so a wrong answer here would be wrong everywhere
 * at once — which is the point of having one function.
 */
describe('the capability function', () => {
  it('offers install and remove only to a writable skill kind', () => {
    const read: Capabilities = { skill: 'read', plugin: 'none', mcp: 'none' }
    const writable: Capabilities = { skill: 'read+write', plugin: 'none', mcp: 'none' }
    const none: Capabilities = { skill: 'none', plugin: 'none', mcp: 'none' }

    expect(admits(read, 'install-skill')).toBe(false)
    expect(admits(read, 'remove-skill')).toBe(false)
    expect(admits(none, 'install-skill')).toBe(false)
    expect(admits(writable, 'install-skill')).toBe(true)
    expect(admits(writable, 'remove-skill')).toBe(true)
  })

  it('gates plugin detail on the plugin capability', () => {
    expect(admits({ skill: 'none', plugin: 'read', pluginDetail: 'full', mcp: 'none' }, 'plugin-detail')).toBe(true)
    expect(admits({ skill: 'none', plugin: 'read', pluginDetail: 'summary', mcp: 'none' }, 'plugin-detail')).toBe(true)
    expect(admits({ skill: 'none', plugin: 'none', mcp: 'none' }, 'plugin-detail')).toBe(false)
  })

  it('gates the MCP snippet and Copy as JSON on the MCP view', () => {
    expect(admits({ skill: 'none', plugin: 'none', mcp: 'read', mcpView: 'snippet' }, 'mcp-snippet')).toBe(true)
    expect(admits({ skill: 'none', plugin: 'none', mcp: 'read', mcpView: 'snippet' }, 'mcp-copy-json')).toBe(true)
    expect(admits({ skill: 'none', plugin: 'none', mcp: 'read', mcpView: 'none' }, 'mcp-snippet')).toBe(false)
    expect(admits({ skill: 'none', plugin: 'none', mcp: 'read', mcpView: 'none' }, 'mcp-copy-json')).toBe(false)
  })

  it('agrees with the shipped matrix for all five agents', () => {
    // OpenCode was the first writer (#33), Claude Code the second (#38), and
    // Codex the third (#39), whose native source is the neutral directory.
    const writableAgents = new Set(['claude-code', 'codex', 'opencode'])

    for (const adapter of adapters) {
      const { capabilities } = adapter.descriptor
      const isWritable = writableAgents.has(adapter.descriptor.agentId)

      expect(admits(capabilities, 'install-skill')).toBe(isWritable)
      expect(admits(capabilities, 'remove-skill')).toBe(isWritable)

      expect(admits(capabilities, 'plugin-detail')).toBe(true)
      expect(admits(capabilities, 'mcp-snippet')).toBe(true)
      expect(admits(capabilities, 'mcp-copy-json')).toBe(true)
    }
  })
})
