import type { AdapterDescriptor } from '../../../shared/adapters/types'

/**
 * Copilot in VS Code's descriptor. Either a CLI profile or a VS Code profile is
 * enough to make it available, and both MCP files are sources: the portable
 * `mcpServers` the harness reads, and the deprecated VS Code `servers` format
 * that still holds servers today (`adapters.md`, footnote 4).
 */
export const copilotVscodeDescriptor: AdapterDescriptor = {
  agentId: 'copilot-vscode',
  displayName: 'Copilot in VS Code',
  verification: { status: 'verified' },
  rootPath: ['~/.copilot', '~/Library/Application Support/Code'],
  capabilities: {
    skill: 'read',
    plugin: 'read',
    pluginDetail: 'full',
    mcp: 'read',
    mcpView: 'snippet',
  },
  sources: [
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
      id: 'skills-compat-agents',
      kind: 'skill',
      path: '~/.agents/skills',
      role: 'compat',
      shape: 'dir',
      format: 'skill-md',
      layout: 'skill-dir',
    },
    {
      id: 'skills-native',
      kind: 'skill',
      path: '~/.copilot/skills',
      role: 'native',
      shape: 'dir',
      format: 'skill-md',
      layout: 'skill-dir',
    },
    {
      id: 'plugins-root',
      kind: 'plugin',
      path: '~/.copilot/installed-plugins',
      role: 'native',
      shape: 'dir',
      format: 'json',
      pluginRoot: { depth: 2, manifest: 'plugin.json' },
    },
    {
      id: 'mcp-native-portable',
      kind: 'mcp',
      path: '~/.copilot/mcp-config.json',
      role: 'native',
      shape: 'file',
      format: 'json',
      slice: 'mcpServers',
    },
    {
      id: 'mcp-native-vscode',
      kind: 'mcp',
      path: '~/Library/Application Support/Code/User/mcp.json',
      role: 'native',
      shape: 'file',
      format: 'json',
      slice: 'servers',
    },
  ],
}
