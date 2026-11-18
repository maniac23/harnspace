import type { ZodError } from 'zod'

import type { IpcChannel } from '../../../shared/ipc/names'

export interface ContractViolationIssue {
  readonly path: string
  readonly code: string
}

/** One issue shape for both directions, so a bad reply and a bad push read alike. */
export const issuesOf = (error: ZodError): readonly ContractViolationIssue[] =>
  error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), code: issue.code }))

/**
 * A broken reply is reported and refused. The sink is the console until #45
 * gives the renderer its diagnostics channel; the obligation to report is
 * `renderer-host.md`'s, the store's refusal is `ipc.md`'s.
 */
export const reportContractViolation = (channel: IpcChannel, issues: readonly ContractViolationIssue[]): void => {
  console.error(`contract violation on ${channel}`, issues)
}

/** A call that could not reach main at all. Still a `Result`, never a rejection. */
export const reportBridgeFailure = (channel: IpcChannel, reason: string): void => {
  console.error(`bridge call failed on ${channel}: ${reason}`)
}
