import { AGENT_IDS, type AgentId } from '../../../../src/shared/agents'

/**
 * The screen's fixtures: one completed scan across the five MCP sources, laid
 * out by normalised name rather than by agent. Six names prove the rules the
 * table exists for: a shared name with different transports, an absent agent,
 * a disabled entry, a Broken entry whose name is still readable, and a name
 * only one agent holds.
 *
 * Paths and values are illustrative. Masked values carry a digest and never a
 * secret (F-09): the copy affordance keeps the same mask, and the drill-down
 * says so in words.
 */

export type McpTransport = 'stdio' | 'http' | 'sse' | 'ws' | 'unknown'
export type McpEnablement = 'on' | 'off' | 'unknown'

export interface MaskedValue {
  readonly kind: 'masked'
  readonly digest: string
}

export type SecretValue = string | MaskedValue

export interface McpEntryFixture {
  /** The agent's own spelling; the row's display name is the first present entry's. */
  readonly name: string
  readonly transport: McpTransport
  readonly rawType?: string
  readonly enablement: McpEnablement
  readonly command?: string
  readonly args?: readonly string[]
  readonly cwd?: string
  readonly url?: string
  readonly env?: Readonly<Record<string, SecretValue>>
  readonly envFile?: string
  readonly headers?: Readonly<Record<string, SecretValue>>
  readonly extra?: Readonly<Record<string, string>>
  /** The agent's default source is used when the entry came from its other file. */
  readonly sourcePath?: string
  /** The table keeps this to one line; the drill-down may explain it in full. */
  readonly problem?: string
  readonly problemDetail?: string
}

export interface McpServerFixture {
  /** The normalised grouping key, which is also the route param. */
  readonly key: string
  readonly entries: Partial<Record<AgentId, McpEntryFixture>>
}

export const MASKED = (digest: string): MaskedValue => ({ kind: 'masked', digest })

export const isMasked = (value: SecretValue): value is MaskedValue => typeof value !== 'string'

export interface AgentSource {
  readonly id: AgentId
  readonly name: string
  /** The matrix's header label; the panel keeps the full registry name. */
  readonly shortName: string
  readonly paths: readonly string[]
}

export const AGENT_NAMES: Readonly<Record<AgentId, string>> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  opencode: 'OpenCode',
  cursor: 'Cursor',
  'copilot-vscode': 'Copilot in VS Code',
}

const AGENT_SHORT_NAMES: Readonly<Record<AgentId, string>> = {
  'claude-code': 'Claude',
  codex: 'Codex',
  opencode: 'OpenCode',
  cursor: 'Cursor',
  'copilot-vscode': 'Copilot',
}

const AGENT_PATHS: Readonly<Record<AgentId, readonly string[]>> = {
  'claude-code': ['~/.claude.json'],
  codex: ['~/.codex/config.toml'],
  opencode: ['~/.config/opencode/opencode.json'],
  cursor: ['~/.cursor/mcp.json'],
  'copilot-vscode': [
    '~/.copilot/mcp-config.json',
    '~/Library/Application Support/Code/User/mcp.json',
  ],
}

/** Registry order is the only column order. */
export const AGENTS: readonly AgentSource[] = AGENT_IDS.map((id) => ({
  id,
  name: AGENT_NAMES[id],
  shortName: AGENT_SHORT_NAMES[id],
  paths: AGENT_PATHS[id],
}))

/** The fields a panel prints, each agent's own spelling so the file can be searched by it. */
export interface AgentFieldLabels {
  readonly command: string
  readonly args: string
  readonly rawType: string
  readonly url: string
  readonly env: string
  readonly envFile: string
  readonly cwd: string
  readonly headers: string
  readonly enablement: string
}

export const MCP_FIELD_LABELS: Readonly<Record<AgentId, AgentFieldLabels>> = {
  'claude-code': {
    command: 'command',
    args: 'args',
    rawType: 'type',
    url: 'url',
    env: 'env',
    envFile: '—',
    cwd: '—',
    headers: 'headers',
    enablement: 'projects[*].disabledMcpServers — not read',
  },
  codex: {
    command: 'command',
    args: 'args',
    rawType: 'type',
    url: 'url',
    env: 'env',
    envFile: '—',
    cwd: 'cwd',
    headers: 'http_headers',
    enablement: 'enabled',
  },
  opencode: {
    command: 'command[0]',
    args: 'command[1:]',
    rawType: 'type',
    url: 'url',
    env: 'environment',
    envFile: '—',
    cwd: 'cwd',
    headers: 'headers',
    enablement: 'disabled',
  },
  cursor: {
    command: 'command',
    args: 'args',
    rawType: 'type, ignored by the IDE',
    url: 'url',
    env: 'env',
    envFile: 'envFile',
    cwd: '—',
    headers: 'headers',
    enablement: '— not in the file',
  },
  'copilot-vscode': {
    command: 'command',
    args: 'args',
    rawType: 'type',
    url: 'url',
    env: 'env',
    envFile: 'envFile',
    cwd: 'cwd',
    headers: 'headers',
    enablement: 'settings.json — not read',
  },
}

const GITHUB_ARGS = ['-y', '@modelcontextprotocol/server-github'] as const

/**
 * Grouped by normalised name and sorted by that name, as the app's derive
 * does. A name is a label; the fixtures do not claim two entries are the same
 * server.
 */
export const MCP_SERVERS: readonly McpServerFixture[] = [
  {
    key: 'filesystem',
    entries: {
      'copilot-vscode': {
        name: 'filesystem',
        transport: 'unknown',
        rawType: 'local',
        enablement: 'unknown',
        command: 'npx',
        args: ['-y', 'server-filesystem', '~/work'],
        sourcePath: '~/Library/Application Support/Code/User/mcp.json',
        problem: 'Needs stdio, http or sse.',
        problemDetail: 'The servers shape expects stdio, http or sse, so this local entry is ignored.',
      },
    },
  },
  {
    key: 'github',
    entries: {
      'claude-code': {
        name: 'GitHub',
        transport: 'stdio',
        enablement: 'unknown',
        command: 'npx',
        args: GITHUB_ARGS,
        env: { GITHUB_TOKEN: MASKED('7a1c') },
      },
      codex: {
        name: 'GitHub',
        transport: 'stdio',
        enablement: 'on',
        command: 'npx',
        args: GITHUB_ARGS,
        env: { GITHUB_TOKEN: MASKED('7a1c') },
      },
      opencode: {
        name: 'GitHub',
        transport: 'stdio',
        enablement: 'on',
        command: 'npx',
        args: GITHUB_ARGS,
        env: { GITHUB_TOKEN: MASKED('7a1c') },
      },
      cursor: {
        name: 'GitHub',
        transport: 'stdio',
        enablement: 'unknown',
        command: 'npx',
        args: GITHUB_ARGS,
        envFile: '~/.cursor/secrets/github.env',
      },
    },
  },
  {
    key: 'linear',
    entries: {
      'claude-code': {
        name: 'linear',
        transport: 'ws',
        enablement: 'unknown',
        url: 'wss://mcp.linear.app/socket',
      },
      'copilot-vscode': {
        name: 'linear',
        transport: 'http',
        enablement: 'unknown',
        url: 'https://mcp.linear.app/mcp',
      },
    },
  },
  {
    key: 'postgres',
    entries: {
      'claude-code': {
        name: 'postgres',
        transport: 'stdio',
        enablement: 'unknown',
        command: 'npx',
        args: ['-y', 'server-postgres'],
      },
      codex: {
        name: 'postgres',
        transport: 'stdio',
        enablement: 'off',
        command: 'npx',
        args: ['-y', 'server-postgres'],
      },
      cursor: {
        name: 'postgres',
        transport: 'stdio',
        enablement: 'unknown',
        command: 'npx',
        args: ['-y', 'server-postgres'],
      },
    },
  },
  {
    key: 'sentry',
    entries: {
      'claude-code': {
        name: 'Sentry',
        transport: 'unknown',
        enablement: 'unknown',
        url: 'https://mcp.sentry.dev/sse',
        problem: 'URL without type is stdio.',
        problemDetail: 'A url with no type is read as stdio, then dropped.',
      },
      codex: {
        name: 'Sentry',
        transport: 'http',
        enablement: 'on',
        url: 'https://mcp.sentry.dev/sse',
      },
    },
  },
  {
    key: 'stripe',
    entries: {
      cursor: {
        name: 'Stripe',
        transport: 'http',
        enablement: 'unknown',
        url: 'https://mcp.stripe.com',
        headers: { Authorization: MASKED('9f2e') },
      },
    },
  },
]
