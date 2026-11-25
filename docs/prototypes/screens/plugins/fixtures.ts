import type { AgentId } from '../../../../src/shared/agents'
import type { HomePath, InstallationStatus, Problem } from '../../../../src/shared/scan'

/**
 * The screen's fixtures: what one completed scan would have produced across the
 * five plugin sources, laid out in registry order and then by name. Chosen to
 * make the absences comparable, not to describe any real Mac.
 *
 * A plugin is a bundle, so a row records what ships inside it as counts. That
 * fact is not on `ParsedResource` today — the manifest carries a name, a
 * version and a description, not contents — so the prototype draws the fact the
 * section needs and records the gap for the docs sweep rather than pretending
 * the scan already has it. The same is true of `lastModified` and the raw
 * manifest preview.
 */
export interface PluginContents {
  readonly skills: number
  readonly commands: number
  readonly agents: number
  readonly hooks: number
  readonly mcpServers: number
}

export const EMPTY_CONTENTS: PluginContents = {
  skills: 0,
  commands: 0,
  agents: 0,
  hooks: 0,
  mcpServers: 0,
}

/** How much this agent's capability lets a row say (`adapters.md`). */
export type PluginDetail = 'full' | 'summary'

/** The manifest facts the scan carries, kept here as the raw preview's source. */
export type PluginManifestFixture = Readonly<Record<string, string>>

export interface PluginFixture {
  /** Stable for one plugin within one scan: its agent, name and version. */
  readonly key: string
  readonly agentId: AgentId
  readonly sourceId: string
  /** The folder the plugin was found in; the detail's Source row names the agent. */
  readonly sourcePath: HomePath
  readonly pluginDetail: PluginDetail
  readonly name: string
  readonly version?: string
  readonly description?: string
  /** The bundle's own folder, which Reveal opens. */
  readonly path: HomePath
  readonly lastModified: string
  readonly status: InstallationStatus
  /** `undefined` when the manifest could not be read, so contents are unknown, not zero. */
  readonly contents?: PluginContents
  readonly problem?: Problem
  readonly manifest?: PluginManifestFixture
  readonly isShadowed?: true
}

export const AGENT_NAMES: Readonly<Record<AgentId, string>> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  opencode: 'OpenCode',
  cursor: 'Cursor',
  'copilot-vscode': 'Copilot in VS Code',
}

/** The folders a completed scan read, one mono line each in the zero state. */
export const PLUGIN_FOLDERS: readonly HomePath[] = [
  '~/.claude/plugins',
  '~/.codex/plugins/cache',
  '~/.config/opencode/plugins',
  '~/.cursor/plugins/local',
  '~/.copilot/installed-plugins',
]

const missingManifest: Problem = {
  code: 'missing-manifest',
  severity: 'resource-broken',
  path: '~/.claude/plugins/store/.claude-plugin/plugin.json',
  message: 'ENOENT: no such file or directory, open ~/.claude/plugins/store/.claude-plugin/plugin.json',
}

/** Registry order, then name; a Shadowed row sits after the copy that wins. */
export const PLUGINS: readonly PluginFixture[] = [
  {
    key: 'superpowers',
    agentId: 'claude-code',
    sourceId: 'plugins-root',
    sourcePath: '~/.claude/plugins',
    pluginDetail: 'full',
    name: 'superpowers',
    version: '4.2.1',
    description: 'Planning, review and debugging skills that work as one method.',
    path: '~/.claude/plugins/superpowers',
    lastModified: '25 Nov 2026, 16:42',
    status: 'detected',
    contents: { skills: 14, commands: 3, agents: 2, hooks: 0, mcpServers: 0 },
    manifest: {
      name: 'superpowers',
      version: '4.2.1',
      description: 'Planning, review and debugging skills that work as one method.',
    },
  },
  {
    key: 'noop',
    agentId: 'claude-code',
    sourceId: 'plugins-root',
    sourcePath: '~/.claude/plugins',
    pluginDetail: 'full',
    name: 'noop',
    version: '0.1.0',
    description: 'A placeholder bundle published before any of its contents existed.',
    path: '~/.claude/plugins/noop',
    lastModified: '22 Nov 2026, 09:05',
    status: 'detected',
    contents: EMPTY_CONTENTS,
    manifest: {
      name: 'noop',
      version: '0.1.0',
      description: 'A placeholder bundle published before any of its contents existed.',
    },
  },
  {
    key: 'store',
    agentId: 'claude-code',
    sourceId: 'plugins-root',
    sourcePath: '~/.claude/plugins',
    pluginDetail: 'full',
    name: 'store',
    path: '~/.claude/plugins/store',
    lastModified: '18 Nov 2026, 17:31',
    status: 'broken',
    problem: missingManifest,
  },
  {
    key: 'vercel',
    agentId: 'codex',
    sourceId: 'plugins-root',
    sourcePath: '~/.codex/plugins/cache',
    pluginDetail: 'full',
    name: 'vercel',
    version: '2.0.0',
    description: 'Deploy and inspect Vercel projects without leaving the agent.',
    path: '~/.codex/plugins/cache/vercel/vercel/2.0.0',
    lastModified: '24 Nov 2026, 14:18',
    status: 'detected',
    contents: { skills: 3, commands: 1, agents: 0, hooks: 0, mcpServers: 1 },
    manifest: {
      name: 'vercel',
      version: '2.0.0',
      description: 'Deploy and inspect Vercel projects without leaving the agent.',
    },
  },
  {
    key: 'linear',
    agentId: 'codex',
    sourceId: 'plugins-root',
    sourcePath: '~/.codex/plugins/cache',
    pluginDetail: 'full',
    name: 'linear',
    version: '1.4.0',
    description: 'Reads and updates Linear issues from a branch name.',
    path: '~/.codex/plugins/cache/openai/linear/1.4.0',
    lastModified: '23 Nov 2026, 11:47',
    status: 'detected',
    contents: { skills: 2, commands: 1, agents: 0, hooks: 0, mcpServers: 0 },
    manifest: {
      name: 'linear',
      version: '1.4.0',
      description: 'Reads and updates Linear issues from a branch name.',
    },
  },
  {
    key: 'linear-preview',
    agentId: 'codex',
    sourceId: 'plugins-root',
    sourcePath: '~/.codex/plugins/cache',
    pluginDetail: 'full',
    name: 'linear',
    version: '1.5.0-beta.1',
    description: 'Reads and updates Linear issues from a branch name.',
    path: '~/.codex/plugins/cache/linear-preview/linear/1.5.0-beta.1',
    lastModified: '25 Nov 2026, 08:20',
    status: 'detected',
    isShadowed: true,
    contents: { skills: 2, commands: 1, agents: 0, hooks: 0, mcpServers: 0 },
    manifest: {
      name: 'linear',
      version: '1.5.0-beta.1',
      description: 'Reads and updates Linear issues from a branch name.',
    },
  },
  {
    key: 'notifier.ts',
    agentId: 'opencode',
    sourceId: 'plugins-root',
    sourcePath: '~/.config/opencode/plugins',
    pluginDetail: 'summary',
    name: 'notifier.ts',
    path: '~/.config/opencode/plugins/notifier.ts',
    lastModified: '21 Nov 2026, 19:02',
    status: 'detected',
  },
  {
    key: 'playwright',
    agentId: 'cursor',
    sourceId: 'plugins-root',
    sourcePath: '~/.cursor/plugins/local',
    pluginDetail: 'full',
    name: 'playwright',
    version: '0.4.0',
    description: 'Drives a local browser through a Playwright session.',
    path: '~/.cursor/plugins/local/playwright',
    lastModified: '20 Nov 2026, 10:36',
    status: 'detected',
    contents: { skills: 2, commands: 1, agents: 0, hooks: 0, mcpServers: 0 },
    manifest: {
      name: 'playwright',
      version: '0.4.0',
      description: 'Drives a local browser through a Playwright session.',
    },
  },
  {
    key: 'engineering-handbook',
    agentId: 'cursor',
    sourceId: 'plugins-root',
    sourcePath: '~/.cursor/plugins/local',
    pluginDetail: 'full',
    name: 'engineering-handbook',
    version: '1.0.0',
    description:
      'Turns a repository’s scattered conventions into one handbook the agent can read: naming, review, release and incident guidance, with enough preamble that the list has to clamp it and the detail has to wrap it across several lines without losing where the paragraph began.',
    path: '~/.cursor/plugins/local/engineering-handbook',
    lastModified: '19 Nov 2026, 15:55',
    status: 'detected',
    contents: { skills: 6, commands: 0, agents: 1, hooks: 0, mcpServers: 0 },
    manifest: {
      name: 'engineering-handbook',
      version: '1.0.0',
      description:
        'Turns a repository’s scattered conventions into one handbook the agent can read: naming, review, release and incident guidance, with enough preamble that the list has to clamp it and the detail has to wrap it across several lines without losing where the paragraph began.',
    },
  },
]

export const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`

const CONTENT_KINDS = [
  { key: 'skills', one: 'skill', many: 'skills' },
  { key: 'commands', one: 'command', many: 'commands' },
  { key: 'agents', one: 'subagent', many: 'subagents' },
  { key: 'hooks', one: 'hook', many: 'hooks' },
  { key: 'mcpServers', one: 'MCP server', many: 'MCP servers' },
] as const satisfies readonly { key: keyof PluginContents; one: string; many: string }[]

export interface ContentCount {
  readonly key: keyof PluginContents
  readonly label: string
}

/** The non-zero contents of a bundle, in display order; empty when nothing is inside. */
export const contentCounts = (plugin: PluginFixture): readonly ContentCount[] => {
  if (plugin.contents === undefined) return []
  return CONTENT_KINDS.flatMap((kind) => {
    const count = plugin.contents?.[kind.key] ?? 0
    return count > 0 ? [{ key: kind.key, label: plural(count, kind.one, kind.many) }] : []
  })
}

/**
 * What a row says when it cannot show counts. Three absences, kept apart on
 * purpose: a plugin the agent's capability only reads in summary has no
 * manifest to list from, an unreadable manifest leaves contents unknown, and a
 * readable manifest with nothing inside is empty. The inline form is short so a
 * list row stays compact; the detail spells it out.
 */
export const contentsFallback = (plugin: PluginFixture): string => {
  if (plugin.pluginDetail === 'summary') return 'Contents not read — this agent’s plugins have no bundle manifest.'
  if (plugin.contents === undefined) return 'Contents unknown — the manifest could not be read.'
  return 'Nothing inside — no skills, commands, subagents, hooks or MCP servers.'
}

export const contentsShortFallback = (plugin: PluginFixture): string => {
  if (plugin.pluginDetail === 'summary') return 'No manifest — summary only.'
  if (plugin.contents === undefined) return 'Contents unknown.'
  return 'Nothing inside.'
}

export const manifestLines = (plugin: PluginFixture): readonly string[] =>
  plugin.manifest === undefined ? [] : JSON.stringify(plugin.manifest, null, 2).split('\n')

export const overviewLines = (plugin: PluginFixture): readonly string[] => [
  `# ${plugin.name.charAt(0).toUpperCase()}${plugin.name.slice(1)}`,
  plugin.description ?? 'No description in the manifest.',
]
