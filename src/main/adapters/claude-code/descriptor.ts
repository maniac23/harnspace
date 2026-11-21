import type { AdapterDescriptor } from '../../../shared/adapters/types'

/**
 * Claude Code's descriptor as far as this ticket reads it: the native skill
 * directory. Plugins and MCP sources join it with the other kinds (#23), and
 * `skill` becomes `read+write` when the first writer lands (#38).
 */
export const claudeCodeDescriptor: AdapterDescriptor = {
  agentId: 'claude-code',
  displayName: 'Claude Code',
  rootPath: ['~/.claude'],
  capabilities: {
    skill: 'read',
    plugin: 'none',
    mcp: 'none',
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
  ],
}
