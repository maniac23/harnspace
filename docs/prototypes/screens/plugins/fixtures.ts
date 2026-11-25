import type { AgentId } from '../../../../src/shared/agents'
import type { HomePath, InstallationStatus, Problem } from '../../../../src/shared/scan'

/**
 * The screen's fixtures: what one completed scan would have produced across the
 * five plugin sources. Chosen to make the absences comparable, not to describe
 * any real Mac.
 *
 * A plugin is a bundle, so a row records what ships inside it as counts. That
 * fact is not on `ParsedResource` today — the manifest carries a name, a
 * version and a description, not contents — so the prototype draws the fact the
 * section needs and records the gap for the docs sweep rather than pretending
 * the scan already has it.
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

export interface PluginFixture {
  /** Stable for one plugin within one scan: the agent and the row's own name. */
  readonly key: string
  readonly name: string
  readonly version?: string
  readonly description?: string
  readonly path: HomePath
  readonly status: InstallationStatus
  /** `undefined` when the manifest could not be read, so contents are unknown, not zero. */
  readonly contents?: PluginContents
  readonly problem?: Problem
  readonly isShadowed?: true
}

export interface PluginGroupFixture {
  readonly agentId: AgentId
  readonly agentName: string
  /** Every plugin source this agent reads; the heading names the one that holds these rows. */
  readonly sourceIds: readonly string[]
  readonly sourcePath: HomePath
  /** `summary` is OpenCode's case: a row can say a name and a location, nothing more. */
  readonly pluginDetail: PluginDetail
  readonly rows: readonly PluginFixture[]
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

export const PLUGIN_GROUPS: readonly PluginGroupFixture[] = [
  {
    agentId: 'claude-code',
    agentName: 'Claude Code',
    sourceIds: ['plugins-root'],
    sourcePath: '~/.claude/plugins',
    pluginDetail: 'full',
    rows: [
      {
        key: 'superpowers',
        name: 'superpowers',
        version: '4.2.1',
        description: 'Planning, review and debugging skills that work as one method.',
        path: '~/.claude/plugins/superpowers',
        status: 'detected',
        contents: { skills: 14, commands: 3, agents: 2, hooks: 0, mcpServers: 0 },
      },
      {
        key: 'noop',
        name: 'noop',
        version: '0.1.0',
        description: 'A placeholder bundle published before any of its contents existed.',
        path: '~/.claude/plugins/noop',
        status: 'detected',
        contents: EMPTY_CONTENTS,
      },
      {
        key: 'store',
        name: 'store',
        path: '~/.claude/plugins/store',
        status: 'broken',
        problem: missingManifest,
      },
    ],
  },
  {
    agentId: 'codex',
    agentName: 'Codex',
    sourceIds: ['plugins-root'],
    sourcePath: '~/.codex/plugins/cache',
    pluginDetail: 'full',
    rows: [
      {
        key: 'vercel',
        name: 'vercel',
        version: '2.0.0',
        description: 'Deploy and inspect Vercel projects without leaving the agent.',
        path: '~/.codex/plugins/cache/vercel/vercel/2.0.0',
        status: 'detected',
        contents: { skills: 3, commands: 1, agents: 0, hooks: 0, mcpServers: 1 },
      },
      {
        key: 'linear',
        name: 'linear',
        version: '1.4.0',
        description: 'Reads and updates Linear issues from a branch name.',
        path: '~/.codex/plugins/cache/openai/linear/1.4.0',
        status: 'detected',
        contents: { skills: 2, commands: 1, agents: 0, hooks: 0, mcpServers: 0 },
      },
      {
        key: 'linear-preview',
        name: 'linear',
        version: '1.5.0-beta.1',
        description: 'Reads and updates Linear issues from a branch name.',
        path: '~/.codex/plugins/cache/linear-preview/linear/1.5.0-beta.1',
        status: 'detected',
        isShadowed: true,
        contents: { skills: 2, commands: 1, agents: 0, hooks: 0, mcpServers: 0 },
      },
    ],
  },
  {
    agentId: 'opencode',
    agentName: 'OpenCode',
    sourceIds: ['plugins-root', 'plugins-config'],
    sourcePath: '~/.config/opencode/plugins',
    pluginDetail: 'summary',
    rows: [
      {
        key: 'notifier.ts',
        name: 'notifier.ts',
        path: '~/.config/opencode/plugins/notifier.ts',
        status: 'detected',
      },
    ],
  },
  {
    agentId: 'cursor',
    agentName: 'Cursor',
    sourceIds: ['plugins-root'],
    sourcePath: '~/.cursor/plugins/local',
    pluginDetail: 'full',
    rows: [
      {
        key: 'playwright',
        name: 'playwright',
        version: '0.4.0',
        description: 'Drives a local browser through a Playwright session.',
        path: '~/.cursor/plugins/local/playwright',
        status: 'detected',
        contents: { skills: 2, commands: 1, agents: 0, hooks: 0, mcpServers: 0 },
      },
    ],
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

/**
 * What a row says it holds. Three absences, kept apart on purpose: a plugin the
 * agent's capability only reads in summary has no manifest to list from, an
 * unreadable manifest leaves contents unknown, and a readable manifest with
 * nothing inside is empty.
 */
export const contentsLabel = (plugin: PluginFixture, detail: PluginDetail): string => {
  if (detail === 'summary') return 'Contents not read — this agent’s plugins have no bundle manifest.'
  if (plugin.contents === undefined) return 'Contents unknown — the manifest could not be read.'

  const contents = plugin.contents
  const parts = CONTENT_KINDS.flatMap((kind) => {
    const count = contents[kind.key]
    return count > 0 ? [plural(count, kind.one, kind.many)] : []
  })

  if (parts.length === 0) return 'Nothing inside — no skills, commands, subagents, hooks or MCP servers.'
  return `Contains ${parts.join(' · ')}`
}
