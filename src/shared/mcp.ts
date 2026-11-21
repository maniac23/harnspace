import { z } from 'zod'

import { AGENT_IDS, type AgentId } from './agents'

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

/** The three value states are a union of objects, so the literal is the discriminator. */
export const isMcpValue = (value: unknown): value is McpValue =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  'kind' in value &&
  (value.kind === 'shown' || value.kind === 'reference' || value.kind === 'masked')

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

/**
 * The one field order the snippet, the drill-down's label list and Copy as JSON
 * share, so a new field is added in one place (`mcp.md`).
 */
export const MCP_SNIPPET_FIELD_ORDER = [
  'transport',
  'rawType',
  'enablement',
  'command',
  'args',
  'cwd',
  'url',
  'env',
  'envFile',
  'headers',
  'extra',
] as const

export type McpSnippetField = (typeof MCP_SNIPPET_FIELD_ORDER)[number]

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
 * The mask on the clipboard is a placeholder, not the digest: the clipboard
 * gets the screen's mask, and `<hidden>` says a value exists without reading
 * like one (`mcp.md`).
 */
const MCP_HIDDEN_PLACEHOLDER = '<hidden>'

/**
 * The value as the clipboard spells it: shown and reference values verbatim,
 * a masked value as `<hidden>`. Equal masks stay equal in the app and out of
 * it; only the digest is dropped, because a clipboard may be pasted anywhere.
 */
const clipboardValue = (value: McpValue): string => (value.kind === 'masked' ? MCP_HIDDEN_PLACEHOLDER : value.value)

const clipboardExtra = (value: unknown): unknown => {
  if (isMcpValue(value)) return clipboardValue(value)
  if (Array.isArray(value)) return value.map(clipboardExtra)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, clipboardExtra(child)]))
  }
  return value
}

/** One `env`/`headers` record, whose values are all `McpValue`s by the schema. */
const clipboardRecord = (record: unknown): unknown => {
  if (record === null || typeof record !== 'object' || Array.isArray(record)) return record
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, clipboardExtra(value)]))
}

const clipboardText = (snippet: McpSnippet): Record<string, unknown> => {
  const display: Record<string, unknown> = {}

  // `Object.entries` follows the snippet's fixed field order, so the clipboard
  // reads exactly as the drill-down does.
  for (const [field, value] of Object.entries(snippet)) {
    display[field] =
      field === 'env' || field === 'headers'
        ? clipboardRecord(value)
        : field === 'extra'
          ? clipboardExtra(value)
          : value
  }

  return display
}

/**
 * The snippet as the drill-down renders it: the normalised entry in the fixed
 * field order, two-space indented, with masked values still carrying their
 * digest. The screen is where a digest is useful for comparison.
 */
export const mcpSnippetJson = (entry: McpServerEntry): string => JSON.stringify(mcpSnippet(entry), null, 2)

/**
 * Copy as JSON: one entry, keyed by the name the agent's file used, masked,
 * two-space indented and newline-terminated (`mcp.md`).
 */
export const mcpClipboardJson = (entry: McpServerEntry): string =>
  `${JSON.stringify({ [entry.name]: clipboardText(mcpSnippet(entry)) }, null, 2)}\n`

/** The one request `mcp:copyJson` accepts: an identity, never a path or a secret. */
export const McpCopyRequestSchema = z.object({ agentId: z.enum(AGENT_IDS), name: z.string().min(1) }).strict()

export type McpCopyRequest = z.infer<typeof McpCopyRequestSchema>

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
