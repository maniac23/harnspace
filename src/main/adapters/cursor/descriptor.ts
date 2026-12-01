import type { AdapterDescriptor } from '../../../shared/adapters/types'

/**
 * Cursor's descriptor. Its own skills directory is `~/.cursor/skills`, which a
 * first launch does not create; `skills-cursor` is a vendor-synced pack and is
 * deliberately not a source (ADR-0009). Compatibility order is the matrix's
 * guess, because Cursor does not document it (`adapters.md`, footnote 8), and
 * the read path stays `unverified` until the release-gate round-trip observes
 * Cursor's loaded-skill list and a real `~/.cursor/mcp.json`.
 */
export const cursorDescriptor: AdapterDescriptor = {
  agentId: 'cursor',
  displayName: 'Cursor',
  verification: {
    status: 'unverified',
    note: 'Cursor’s own loaded-skill list and a real ~/.cursor/mcp.json have not been observed, and its compatibility order is a guess, so what Cursor reads is unproven.',
  },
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
