import type { AgentId } from '../../shared/agents'
import type { DiagnosticKind } from '../../shared/diagnostics'
import type { ScanFailureCode } from '../../shared/ipc/state'
import type { InstallationStatus, ProblemCode, ResourceKind } from '../../shared/scan'
import type { ConflictCode, JournalState, WriteFailureCode, WriteOperation, WriteStep } from '../../shared/write'

/**
 * The closed event catalogue from `docs/architecture/diagnostics.md`, limited
 * to the events M0 can produce. An event that is not in this table does not
 * type-check; adding one is a change to the architecture document, not a call
 * site.
 *
 * The two type layers are deliberate: the writer's parameter has no free-form
 * `message` or `details`, so a literal secret has nowhere to travel.
 */

export type LogLevel = 'info' | 'warn' | 'error'

/** Envelope keys are short on purpose; a line is one JSON object. */
export interface LogEnvelope {
  readonly v: 1
  /** ISO-8601 UTC with milliseconds. */
  readonly t: string
  readonly level: LogLevel
  /** The `ses_` id of the writing process. */
  readonly session: string
  readonly event: string
}

export interface SessionStart {
  readonly appVersion: string
  readonly electron: string
  readonly chromium: string
  readonly node: string
  readonly macOS: string
  readonly arch: string
  readonly locale: string
  readonly isPackaged: boolean
}

export interface EventFields {
  'session-start': SessionStart
  'session-end': { readonly reason: 'quit' | 'restart' }
  'unclean-shutdown': { readonly previousSession: string }
  'second-instance': Record<string, never>
  migration: { readonly applied: number; readonly schemaVersion: number }
  'db-version-skew': { readonly appSchema: number; readonly fileVersion: number }
  'db-quarantine': { readonly path: string }
  'app-meta-unreadable': { readonly key: string; readonly code: string }
  'scan-start': { readonly generation: number; readonly agents: readonly AgentId[] }
  'scan-complete': {
    readonly generation: number
    readonly durationMs: number
    readonly counts: Readonly<Record<ResourceKind, number>>
    readonly statuses: Readonly<Record<InstallationStatus, number>>
    readonly problems: number
  }
  'scan-cancel': { readonly generation: number }
  'scan-failed': { readonly generation: number; readonly code: ScanFailureCode }
  'scan-source-error': {
    readonly generation: number
    readonly agent: AgentId
    readonly source: string
    readonly code: ProblemCode
  }
  'scan-problem': {
    readonly code: ProblemCode
    readonly agent: AgentId
    readonly source: string
    readonly path: string
  }
  'scan-problems-truncated': { readonly omitted: number }
  'import-stale-generation': { readonly generation: number; readonly stored: number }

  'write-previewed': {
    readonly planId: string
    readonly operation: WriteOperation
    readonly agent: AgentId
    readonly source: string
    readonly resourceName: string
    readonly fileCount: number
    readonly bytes: number
    readonly conflicts: readonly ConflictCode[]
  }
  'write-step': { readonly journalId: string; readonly step: WriteStep }
  'write-committed': { readonly journalId: string; readonly durationMs: number }
  'write-failed': {
    readonly journalId: string
    readonly step: WriteStep
    readonly code: WriteFailureCode
    readonly backupId?: string
  }
  'write-unresolved': { readonly journalId: string; readonly backupId?: string }
  'journal-recovery': {
    readonly journalId: string
    readonly from: JournalState
    readonly to: JournalState
  }
  'plan-stale': { readonly planId: string; readonly reason: 'expired' | 'unknown' }
  'backup-pruned': { readonly backupId: string }

  'untrusted-sender': { readonly channel: string; readonly origin: string; readonly senderId: number }
  'invalid-request': { readonly channel: string; readonly issues: readonly string[] }
  'state-invalid': { readonly issues: readonly string[] }
  'handler-error': {
    readonly channel: string
    readonly code: string
    readonly message: string
    readonly stack?: string
  }
  'contract-violation': { readonly channel: string; readonly issues: readonly string[] }
  'csp-violation': {
    readonly directive: string
    readonly blockedURI: string
    readonly sourceFile?: string
    readonly line?: number
    readonly column?: number
    readonly disposition: string
  }
  'renderer-error': { readonly name: string; readonly message: string; readonly stack?: string }
  'diagnostic-suppressed': { readonly kind: DiagnosticKind; readonly count: number }
  'unhandled-rejection': { readonly message: string }
  'renderer-gone': { readonly reason: string; readonly exitCode: number }
  'did-fail-load': {
    readonly errorCode: number
    readonly description: string
    readonly isMainFrame: boolean
  }
}

export type LogEventName = keyof EventFields

/** The level is a property of the event, not of the call. */
export const EVENT_LEVELS: Readonly<Record<LogEventName, LogLevel>> = {
  'session-start': 'info',
  'session-end': 'info',
  'unclean-shutdown': 'warn',
  'second-instance': 'info',
  migration: 'info',
  'db-version-skew': 'error',
  'db-quarantine': 'error',
  'app-meta-unreadable': 'warn',
  'scan-start': 'info',
  'scan-complete': 'info',
  'scan-cancel': 'info',
  'scan-failed': 'error',
  'scan-source-error': 'error',
  'scan-problem': 'info',
  'scan-problems-truncated': 'warn',
  'import-stale-generation': 'warn',

  'write-previewed': 'info',
  'write-step': 'info',
  'write-committed': 'info',
  'write-failed': 'error',
  'write-unresolved': 'error',
  'journal-recovery': 'info',
  'plan-stale': 'warn',
  'backup-pruned': 'info',

  'untrusted-sender': 'warn',
  'invalid-request': 'warn',
  'state-invalid': 'error',
  'handler-error': 'error',
  'contract-violation': 'error',
  'csp-violation': 'error',
  'renderer-error': 'error',
  'diagnostic-suppressed': 'warn',
  'unhandled-rejection': 'error',
  'renderer-gone': 'error',
  'did-fail-load': 'error',
}
