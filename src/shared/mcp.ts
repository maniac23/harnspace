import { z } from 'zod'

import type { AgentId } from './agents'

/**
 * `mcp.md`'s wire entry exactly: every value three-state, transport derived by
 * the agent, extra holding everything unrecognised. The schema is the model,
 * so an unmasked literal cannot cross the bridge: there is no `string` where a
 * `McpValue` belongs.
 */

export const MCP_TRANSPORTS = ['stdio', 'http', 'sse', 'ws', 'unknown'] as const

export type Transport = (typeof MCP_TRANSPORTS)[number]

export const MCP_ENABLEMENTS = ['on', 'off', 'unknown'] as const

export type McpEnablement = (typeof MCP_ENABLEMENTS)[number]

export const McpValueSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('shown'), value: z.string() }).strict(),
  z.object({ kind: z.literal('reference'), value: z.string() }).strict(),
  z.object({ kind: z.literal('masked'), digest: z.string().regex(/^[0-9a-f]{4}$/) }).strict(),
])

export type McpValue = z.infer<typeof McpValueSchema>

export type ExtraValue =
  McpValue | number | boolean | null | readonly ExtraValue[] | { readonly [key: string]: ExtraValue }

export const ExtraValueSchema = z.lazy(() =>
  z.union([
    McpValueSchema,
    z.number(),
    z.boolean(),
    z.null(),
    z.array(ExtraValueSchema),
    z.record(z.string(), ExtraValueSchema),
  ]),
) as unknown as z.ZodType<ExtraValue>

export const McpServerEntrySchema = z
  .object({
    name: z.string().min(1),
    transport: z.enum(MCP_TRANSPORTS),
    rawType: z.string().optional(),
    command: z.string().optional(),
    args: z.array(z.string()).optional(),
    env: z.record(z.string(), McpValueSchema).optional(),
    envFile: z.string().optional(),
    cwd: z.string().optional(),
    url: z.string().optional(),
    headers: z.record(z.string(), McpValueSchema).optional(),
    enablement: z.enum(MCP_ENABLEMENTS),
    extra: z.record(z.string(), ExtraValueSchema),
  })
  .strict()

export type McpServerEntry = z.infer<typeof McpServerEntrySchema>

/**
 * The snippet's field order, fixed by `mcp.md` so two agents' entries can be
 * compared without re-reading labels. `extra` always comes last.
 */
export interface McpSnippet {
  readonly transport: Transport
  readonly rawType?: string
  readonly enablement: McpEnablement
  readonly command?: string
  readonly args?: readonly string[]
  readonly cwd?: string
  readonly url?: string
  readonly env?: Readonly<Record<string, McpValue>>
  readonly envFile?: string
  readonly headers?: Readonly<Record<string, McpValue>>
  readonly extra?: Readonly<Record<string, ExtraValue>>
}

const hasEntries = (value: Readonly<Record<string, unknown>> | undefined): boolean =>
  value !== undefined && Object.keys(value).length > 0

/**
 * The normalised entry as the drill-down renders it: JSON-shaped, in the fixed
 * order, with empty optional fields omitted. Masked values stay `McpValue`s, so
 * the snippet shows the digest rather than assuming a mask happened.
 */
export const mcpSnippet = (entry: McpServerEntry): McpSnippet => ({
  transport: entry.transport,
  ...(entry.rawType === undefined ? {} : { rawType: entry.rawType }),
  enablement: entry.enablement,
  ...(entry.command === undefined ? {} : { command: entry.command }),
  ...(entry.args === undefined || entry.args.length === 0 ? {} : { args: entry.args }),
  ...(entry.cwd === undefined ? {} : { cwd: entry.cwd }),
  ...(entry.url === undefined ? {} : { url: entry.url }),
  ...(hasEntries(entry.env) ? { env: entry.env } : {}),
  ...(entry.envFile === undefined ? {} : { envFile: entry.envFile }),
  ...(hasEntries(entry.headers) ? { headers: entry.headers } : {}),
  ...(hasEntries(entry.extra) ? { extra: entry.extra } : {}),
})

/**
 * The one source shape whose container is `servers`: Copilot's deprecated
 * VS Code column. Its `type` is required and its transport vocabulary is the
 * transport names, unlike the portable shape (`mcp.md`).
 */
export const isVscodeMcpShape = (source: { readonly slice?: string }): boolean => source.slice === 'servers'

/** The fields whose label is the agent's own spelling in `mcp.md`'s table. */
export const MCP_LABEL_FIELDS = [
  'container',
  'name',
  'command',
  'args',
  'env',
  'envFile',
  'cwd',
  'url',
  'headers',
  'enablement',
  'rawType',
] as const

export type McpLabelField = (typeof MCP_LABEL_FIELDS)[number]

export type McpFieldLabels = Readonly<Record<McpLabelField, string>>

/**
 * `mcp.md`'s label table, per agent: the drill-down prints the agent's own
 * spelling so the user can find the same word in the file. Copilot's portable
 * column is the agent's current format; the VS Code column is separate because
 * one agent reads two formats.
 */
export const MCP_FIELD_LABELS: Readonly<Record<AgentId, McpFieldLabels>> = {
  'claude-code': {
    container: 'mcpServers',
    name: 'map key',
    command: 'command',
    args: 'args',
    env: 'env',
    envFile: '—',
    cwd: '—',
    url: 'url',
    headers: 'headers',
    enablement: 'projects[*].disabledMcpServers — not read',
    rawType: 'type',
  },
  codex: {
    container: '[mcp_servers]',
    name: 'map key',
    command: 'command',
    args: 'args',
    env: 'env',
    envFile: '—',
    cwd: 'cwd',
    url: 'url',
    headers: 'http_headers',
    enablement: 'enabled',
    rawType: '—',
  },
  opencode: {
    container: 'mcp.servers',
    name: 'map key',
    command: 'command[0]',
    args: 'command[1:]',
    env: 'environment',
    envFile: '—',
    cwd: 'cwd',
    url: 'url',
    headers: 'headers',
    enablement: 'disabled',
    rawType: 'type',
  },
  cursor: {
    container: 'mcpServers',
    name: 'map key',
    command: 'command',
    args: 'args',
    env: 'env',
    envFile: 'envFile',
    cwd: '—',
    url: 'url',
    headers: 'headers',
    enablement: '— not in the file',
    rawType: 'type, ignored by the IDE',
  },
  'copilot-vscode': {
    container: 'mcpServers',
    name: 'map key',
    command: 'command',
    args: 'args',
    env: 'env',
    envFile: '—',
    cwd: 'cwd',
    url: 'url',
    headers: 'headers',
    enablement: 'settings.json — not read',
    rawType: 'type',
  },
}

/** Copilot's VS Code `servers` column, whose container and `envFile` differ. */
export const MCP_VSCODE_FIELD_LABELS: McpFieldLabels = {
  ...MCP_FIELD_LABELS['copilot-vscode'],
  container: 'servers',
  envFile: 'envFile',
  enablement: '— not in the file',
}
