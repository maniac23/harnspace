import type { AdapterDescriptor } from '../../../shared/adapters/types'

/**
 * Claude Code's descriptor. All three kinds are read; `skill` becomes
 * `read+write` when the first writer lands (#38), and MCP is user scope only —
 * a project `.mcp.json` is below the home directory, which the MVP never reads.
 */
export const claudeCodeDescriptor: AdapterDescriptor = {
  agentId: 'claude-code',
  displayName: 'Claude Code',
  rootPath: ['~/.claude'],
  capabilities: {
    skill: 'read',
    plugin: 'read',
    pluginDetail: 'full',
    mcp: 'read',
    mcpView: 'snippet',
  },
  sources: [
    {
      id: 'skills-native',
      kind: 'skill',
      path: '~/.claude/skills',
      role: 'native',
      shape: 'dir',
      format: 'skill-md',
      layout: 'skill-dir',
    },
    {
      id: 'plugins-root',
      kind: 'plugin',
      path: '~/.claude/plugins',
      role: 'native',
      shape: 'dir',
      format: 'json',
      pluginRoot: { depth: 1, manifest: '.claude-plugin/plugin.json' },
    },
    {
      id: 'mcp-native',
      kind: 'mcp',
      path: '~/.claude.json',
      role: 'native',
      shape: 'file',
      format: 'json',
      slice: 'mcpServers',
    },
  ],
}
