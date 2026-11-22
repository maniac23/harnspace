import type { WriteStep } from '../../shared/write'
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
} as const satisfies Record<string, Omit<JournalFailure, 'message'> & { readonly step: WriteStep }>

export type WriteFailureKey = keyof typeof WRITE_FAILURE

export const failureOf = (key: WriteFailureKey, message: string): JournalFailure => ({
  ...WRITE_FAILURE[key],
  message,
})
