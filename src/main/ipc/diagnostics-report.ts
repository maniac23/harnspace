import type { IpcMainEvent } from 'electron'

import { DiagnosticRecordSchema, type DiagnosticRecord } from '../../shared/diagnostics'
import { reportChannels } from '../../shared/ipc/names'
import type { LogSink } from '../diagnostics/log'
import { createDiagnosticLimiter } from '../diagnostics/rate-limit'
import { issuePaths } from '../issue-paths'
import { checkTrustedSender, guardEventOf, type SenderFacts } from './guard'

const REPORT_CHANNEL = reportChannels[0]

/**
 * The renderer's one fire-and-forget transport. It is an `on`-style message
 * rather than an invoke because there is no reply: a dropped report cannot
 * carry a code back, which is why an untrusted sender is logged and the report
 * discarded (`docs/architecture/ipc.md`, the diagnostics channel).
 *
 * The payload is parsed with the shared closed union before the sink sees it,
 * so a free-form event name never becomes a log line. The limiter then decides
 * whether this record is written, and flushes the previous window's suppressed
 * count onto the first record the kind accepts again.
 */
export interface DiagnosticReportTransport {
  on(channel: string, listener: (event: IpcMainEvent, payload: unknown) => void): void
}

export interface DiagnosticReportOptions {
  readonly ipcMain: DiagnosticReportTransport
  readonly log: LogSink
  readonly allowedOrigins: readonly string[]
  readonly isRegisteredWindow: (id: number) => boolean
  /** Injected only so a test can cross a window boundary without waiting. */
  readonly now?: () => number
}

/** The rename `diagnostics.md` promises: a record's fields become the event's. */
const emitDiagnosticRecord = (log: LogSink, record: DiagnosticRecord): void => {
  switch (record.kind) {
    case 'csp-violation':
      log.emit('csp-violation', {
        directive: record.directive,
        blockedURI: record.blockedURI,
        sourceFile: record.sourceFile,
        line: record.line,
        column: record.column,
        disposition: record.disposition,
      })
      return
    case 'renderer-error':
      log.emit('renderer-error', {
        name: record.name,
        message: record.message,
        stack: record.stack,
      })
      return
    case 'unhandled-rejection':
      log.emit('unhandled-rejection', { message: record.message })
      return
    case 'contract-violation':
      log.emit('contract-violation', {
        channel: record.channel,
        issues: record.issues.map((issue) => issue.path),
      })
      return
  }
}

const logUntrusted = (log: LogSink, sender: SenderFacts): void => {
  log.emit('untrusted-sender', {
    channel: REPORT_CHANNEL,
    origin: sender.origin,
    senderId: sender.senderId,
  })
}

export const registerDiagnosticReports = (options: DiagnosticReportOptions): void => {
  const limiter = createDiagnosticLimiter({ now: options.now })

  options.ipcMain.on(REPORT_CHANNEL, (event, raw) => {
    const sender = checkTrustedSender(guardEventOf(event), options.allowedOrigins, options.isRegisteredWindow)
    if (!sender.isTrusted) {
      logUntrusted(options.log, sender)
      return
    }

    const parsed = DiagnosticRecordSchema.safeParse(raw)
    if (!parsed.success) {
      options.log.emit('invalid-request', {
        channel: REPORT_CHANNEL,
        issues: issuePaths(parsed.error),
      })
      return
    }

    const admission = limiter.admit(parsed.data.kind)
    if (!admission.accepted) return

    if (admission.suppressedInPreviousWindow > 0) {
      options.log.emit('diagnostic-suppressed', {
        kind: parsed.data.kind,
        count: admission.suppressedInPreviousWindow,
      })
    }

    emitDiagnosticRecord(options.log, parsed.data)
  })
}
