import { z } from 'zod'

/**
 * The four structured records the renderer may report, exactly as
 * `docs/architecture/ipc.md` defines them. A record is never a pre-formatted
 * line: `diagnostics.md` owns the format, so a field rename here must not need
 * a change in the renderer.
 *
 * The union is closed. A free-form event name has nowhere to travel, and main
 * parses every report with this schema before it reaches the sink.
 */

export const ContractViolationIssueSchema = z
  .object({
    path: z.string(),
    code: z.string(),
  })
  .strict()

const CspViolationRecordSchema = z
  .object({
    kind: z.literal('csp-violation'),
    directive: z.string(),
    blockedURI: z.string(),
    sourceFile: z.string().optional(),
    line: z.number().int().nonnegative().optional(),
    column: z.number().int().nonnegative().optional(),
    disposition: z.string(),
  })
  .strict()

const RendererErrorRecordSchema = z
  .object({
    kind: z.literal('renderer-error'),
    name: z.string(),
    message: z.string(),
    stack: z.string().optional(),
  })
  .strict()

const UnhandledRejectionRecordSchema = z
  .object({
    kind: z.literal('unhandled-rejection'),
    message: z.string(),
  })
  .strict()

const ContractViolationRecordSchema = z
  .object({
    kind: z.literal('contract-violation'),
    channel: z.string(),
    issues: z.array(ContractViolationIssueSchema),
  })
  .strict()

export const DiagnosticRecordSchema = z.discriminatedUnion('kind', [
  CspViolationRecordSchema,
  RendererErrorRecordSchema,
  UnhandledRejectionRecordSchema,
  ContractViolationRecordSchema,
])

export type DiagnosticRecord = z.infer<typeof DiagnosticRecordSchema>
export type DiagnosticKind = DiagnosticRecord['kind']
export type ContractViolationIssue = z.infer<typeof ContractViolationIssueSchema>
