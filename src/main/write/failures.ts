import type { JournalFailure } from './journal'

/**
 * The closed set of failure facts a write can record. Kept together so a step
 * or code cannot drift between the executor and recovery, and so the log and a
 * diagnostics snapshot read one vocabulary.
 */

export const WRITE_FAILURE = {
  sourceChanged: { step: 're-check-source', code: 'source-changed' },
  targetAppeared: { step: 'rename', code: 'target-exists' },
  targetVanished: { step: 'rename', code: 'target-absent' },
  verificationMismatch: { step: 'verify', code: 'verification-mismatch' },
  rollbackFailed: { step: 'verify', code: 'rollback-failed' },
  insufficientSpace: { step: 'free-space', code: 'insufficient-space' },
  interrupted: { step: 'recovery', code: 'interrupted' },
  recoveryRollbackFailed: { step: 'recovery', code: 'rollback-failed' },
} as const satisfies Record<string, Omit<JournalFailure, 'message'>>

export type WriteFailureKey = keyof typeof WRITE_FAILURE

export const failureOf = (key: WriteFailureKey, message: string): JournalFailure => ({
  ...WRITE_FAILURE[key],
  message,
})
