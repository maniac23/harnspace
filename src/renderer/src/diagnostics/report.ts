import type { ZodError } from 'zod'

import type { ContractViolationIssue, DiagnosticRecord } from '../../../shared/diagnostics'
import type { IpcChannel } from '../../../shared/ipc/names'
import { bridgeOf } from '../bridge/global'

/** One issue shape for both directions, so a bad reply and a bad push read alike. */
export const issuesOf = (error: ZodError): readonly ContractViolationIssue[] =>
  error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), code: issue.code }))

/**
 * The renderer's only sink is `diagnostics:report` (`ipc.md`). It is
 * fire-and-forget, so a report made while the bridge is absent is dropped
 * rather than deferred: the bridge is exposed at preload module scope, and a
 * missing one is a wiring fault, not a diagnostic fact.
 */
export const reportDiagnostic = (record: DiagnosticRecord): void => {
  bridgeOf()?.diagnostics.report(record)
}

/**
 * A broken reply is reported and refused. The store stays untouched; the log
 * line is the record of why (`renderer-host.md`, the obligation; `ipc.md`, the
 * transport).
 */
export const reportContractViolation = (channel: IpcChannel, issues: readonly ContractViolationIssue[]): void => {
  reportDiagnostic({ kind: 'contract-violation', channel, issues: [...issues] })
}

/** A call that could not reach main at all is a renderer-side failure, still a `Result`. */
export const reportBridgeFailure = (channel: IpcChannel, reason: string): void => {
  reportDiagnostic({
    kind: 'renderer-error',
    name: 'BridgeError',
    message: `bridge call failed on ${channel}: ${reason}`,
  })
}
