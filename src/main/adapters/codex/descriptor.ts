import type { AdapterDescriptor } from '../../../shared/adapters/types'

/**
 * Codex's descriptor. Its skills live in the neutral `~/.agents/skills` — the
 * user's canonical directory — while its own root is `~/.codex`, which is why
 * availability and sources are separate (`adapters.md`, rule 3). The plugin
 * cache is five levels below the root and every cached plugin ships the legacy
 * `.codex-plugin/plugin.json`, per the census and ADR-0009.
 */
export const codexDescriptor: AdapterDescriptor = {
  agentId: 'codex',
  displayName: 'Codex',
  verification: { status: 'verified' },
  rootPath: ['~/.codex'],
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
      path: '~/.agents/skills',
      role: 'native',
      shape: 'dir',
      format: 'skill-md',
      layout: 'skill-dir',
    },
    {
      id: 'plugins-root',
      kind: 'plugin',
      path: '~/.codex/plugins/cache',
      role: 'native',
      shape: 'dir',
      format: 'json',
      pluginRoot: { depth: 3, manifest: '.codex-plugin/plugin.json' },
    },
    {
      id: 'mcp-native',
      kind: 'mcp',
      path: '~/.codex/config.toml',
      role: 'native',
      shape: 'file',
      format: 'toml',
      slice: 'mcp_servers',
    },
  ],
}
