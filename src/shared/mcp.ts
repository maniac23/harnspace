import { z } from 'zod'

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
