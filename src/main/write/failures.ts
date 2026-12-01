import type { WriteFailureCode, WriteStep } from '../../shared/write'
import type { JournalFailure } from './journal'

/**
 * The closed set of failure facts a write can record. Kept together so a step
 * or code cannot drift between the executor and recovery, and so the log, the
 * diagnostics snapshot and the execute reply read one vocabulary. `step` is the
 * wire's `WriteStep`, so a failure names the sequence the preview already shows
 * (`ipc.md`, `WriteOutcome`).
 */

export const WRITE_FAILURE = {
  sourceChanged: { step: 'stage', code: 'source-changed' },
  targetAppeared: { step: 'swap', code: 'target-exists' },
  targetVanished: { step: 'swap', code: 'target-absent' },
  verificationMismatch: { step: 'verify', code: 'verification-mismatch' },
  rollbackFailed: { step: 'rollback', code: 'rollback-failed' },
  // The free-space estimate runs before any backup exists, so the write fails
  // in planning rather than in the backup.
  insufficientSpace: { step: 'plan', code: 'insufficient-space' },
  interrupted: { step: 'rollback', code: 'interrupted' },
  recoveryRollbackFailed: { step: 'rollback', code: 'rollback-failed' },
} as const satisfies Record<
  string,
  Omit<JournalFailure, 'message'> & {
    readonly step: WriteStep
    readonly code: WriteFailureCode
  }
>

export type WriteFailureKey = keyof typeof WRITE_FAILURE

/**
 * `unknown` is the honest answer when a journal row's failure is missing or
 * unreadable. `handler-error` remains the only free string in the log
 * (`diagnostics.md`).
 */
export const UNKNOWN_WRITE_FAILURE_STEP = 'commit' as const
export const UNKNOWN_WRITE_FAILURE_CODE = 'unknown' as const satisfies WriteFailureCode

const KNOWN_FAILURE_CODES: ReadonlySet<string> = new Set(Object.values(WRITE_FAILURE).map((failure) => failure.code))

export const isWriteFailureCode = (value: string | undefined): value is WriteFailureCode =>
  value !== undefined && (value === UNKNOWN_WRITE_FAILURE_CODE || KNOWN_FAILURE_CODES.has(value))

export const failureOf = (key: WriteFailureKey, message: string): JournalFailure => ({
  ...WRITE_FAILURE[key],
  message,
})
