import type { AdapterDescriptor } from '../../../shared/adapters/types'

/**
 * OpenCode's descriptor. It reads the widest set of compatibility locations,
 * lowest precedence first — `~/.claude/skills`, then `~/.agents/skills`, then
 * its own — and its native reader is the only `flat-or-nested` one.
 *
 * MCP is four sources over two files: the deprecated `mcp` shape before the
 * current `mcp.servers`, and `.json` before `.jsonc`, so a current entry
 * outranks a deprecated one of the same name (`adapters.md`, footnote 9).
 * Every `opencode.json` source is JSONC: OpenCode accepts JSONC in either file
 * name, so a trailing comma or a comment there is still a config it loads
 * (`adapters.md`, footnote 5).
 * Plugins are JS/TS modules, so their detail stops at name and location.
 */
export const opencodeDescriptor: AdapterDescriptor = {
  agentId: 'opencode',
  displayName: 'OpenCode',
  verification: { status: 'verified' },
  rootPath: ['~/.config/opencode'],
  capabilities: {
    skill: 'read+write',
    plugin: 'read',
    pluginDetail: 'summary',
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
      path: '~/.config/opencode/skills',
      role: 'native',
      shape: 'dir',
      format: 'skill-md',
      layout: 'flat-or-nested',
    },
    {
      id: 'plugins-root',
      kind: 'plugin',
      path: '~/.config/opencode/plugins',
      role: 'native',
      shape: 'dir',
      format: 'json',
    },
    {
      id: 'plugins-config',
      kind: 'plugin',
      path: '~/.config/opencode/opencode.json',
      role: 'native',
      shape: 'file',
      format: 'jsonc',
      pluginList: 'plugins',
    },
    {
      id: 'mcp-native-legacy-json',
      kind: 'mcp',
      path: '~/.config/opencode/opencode.json',
      role: 'native',
      shape: 'file',
      format: 'jsonc',
      slice: 'mcp',
      exclude: ['servers'],
    },
    {
      id: 'mcp-native-legacy-jsonc',
      kind: 'mcp',
      path: '~/.config/opencode/opencode.jsonc',
      role: 'native',
      shape: 'file',
      format: 'jsonc',
      slice: 'mcp',
      exclude: ['servers'],
    },
    {
      id: 'mcp-native-json',
      kind: 'mcp',
      path: '~/.config/opencode/opencode.json',
      role: 'native',
      shape: 'file',
      format: 'jsonc',
      slice: 'mcp.servers',
    },
    {
      id: 'mcp-native-jsonc',
      kind: 'mcp',
      path: '~/.config/opencode/opencode.jsonc',
      role: 'native',
      shape: 'file',
      format: 'jsonc',
      slice: 'mcp.servers',
    },
  ],
}
