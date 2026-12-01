import type { AdapterDescriptor } from '../../../shared/adapters/types'

/**
 * Claude Code's descriptor. Skills are read and written — a directory holding
 * `SKILL.md` is the format every writable agent accepts, so the shared write
 * path copies it unchanged (`adapters.md`, ADR-0013) — while plugins and MCP are
 * read only. MCP is user scope only: a project `.mcp.json` is below the home
 * directory, which the MVP never reads.
 */
export const claudeCodeDescriptor: AdapterDescriptor = {
  agentId: 'claude-code',
  displayName: 'Claude Code',
  verification: { status: 'verified' },
  rootPath: ['~/.claude'],
  capabilities: {
    skill: 'read+write',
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
