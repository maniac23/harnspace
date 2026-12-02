import type { AdapterDescriptor } from '../../../shared/adapters/types'

/**
 * Cursor's descriptor. Its own skills directory is `~/.cursor/skills`, which a
 * first launch does not create; `skills-cursor` is a vendor-synced pack and is
 * deliberately not a source (ADR-0009). The release-gate round-trip observed
 * Cursor 3.32.25 load a fixture from each skill source and a `~/.cursor/mcp.json`
 * entry (`adapters.md`, footnote 10). Compatibility order remains the matrix's
 * guess, because Cursor does not document it (footnote 8).
 */
export const cursorDescriptor: AdapterDescriptor = {
  agentId: 'cursor',
  displayName: 'Cursor',
  verification: { status: 'verified' },
  rootPath: ['~/.cursor'],
  capabilities: {
    skill: 'read',
    plugin: 'read',
    pluginDetail: 'full',
    mcp: 'read',
    mcpView: 'snippet',
  },
  sources: [
    {
      id: 'skills-compat-agents',
      kind: 'skill',
      path: '~/.agents/skills',
      role: 'compat',
      shape: 'dir',
      format: 'skill-md',
      layout: 'skill-dir',
    },
    {
      id: 'skills-compat-claude',
      kind: 'skill',
      path: '~/.claude/skills',
      role: 'compat',
      shape: 'dir',
      format: 'skill-md',
      layout: 'skill-dir',
    },
    {
      id: 'skills-native',
      kind: 'skill',
      path: '~/.cursor/skills',
      role: 'native',
      shape: 'dir',
      format: 'skill-md',
      layout: 'skill-dir',
    },
    {
      id: 'plugins-root',
      kind: 'plugin',
      path: '~/.cursor/plugins/local',
      role: 'native',
      shape: 'dir',
      format: 'json',
      pluginRoot: { depth: 1, manifest: 'plugin.json' },
    },
    {
      id: 'mcp-native',
      kind: 'mcp',
      path: '~/.cursor/mcp.json',
      role: 'native',
      shape: 'file',
      format: 'json',
      slice: 'mcpServers',
    },
  ],
}
