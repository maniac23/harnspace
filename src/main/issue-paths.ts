import type { z } from 'zod'

/**
 * The one spelling of a schema failure in the log: each issue's path joined by
 * dots. `invalid-request` and `state-invalid` share it, so a field name greps
 * across both events and neither can drift from the other.
 */
export const issuePaths = (error: z.ZodError): readonly string[] =>
  error.issues.map((issue) => issue.path.map(String).join('.'))
