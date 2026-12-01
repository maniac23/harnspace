import type { DiagnosticRecord } from '../../../shared/diagnostics'
import { reportDiagnostic } from './report'

/**
 * The renderer's three listeners: a window `error`, an `unhandledrejection`
 * and the `securitypolicyviolation` `renderer-host.md` obliges. Each becomes
 * one structured record; the record carries no file text and no page URL. The
 * CSP record carries only the five fields the event itself names, so the
 * renderer adds no URL of its own. A rejected value that is neither an Error
 * nor a string is reported as `unknown` rather than stringified into a message
 * that could quote user data.
 */

/** The slice of `Window` this needs, so a test target is a plain object. */
export interface DiagnosticListenerTarget {
  addEventListener(type: string, listener: (event: Event) => void): void
}

export const rendererErrorRecord = (event: ErrorEvent): DiagnosticRecord => {
  const error: unknown = event.error
  if (error instanceof Error) {
    return {
      kind: 'renderer-error',
      name: error.name,
      message: error.message,
      ...(error.stack === undefined ? {} : { stack: error.stack }),
    }
  }

  return { kind: 'renderer-error', name: 'Error', message: event.message }
}

export const unhandledRejectionRecord = (event: PromiseRejectionEvent): DiagnosticRecord => {
  const reason: unknown = event.reason
  if (reason instanceof Error) return { kind: 'unhandled-rejection', message: reason.message }
  return { kind: 'unhandled-rejection', message: typeof reason === 'string' ? reason : 'unknown' }
}

export const cspViolationRecord = (event: SecurityPolicyViolationEvent): DiagnosticRecord => ({
  kind: 'csp-violation',
  directive: event.violatedDirective,
  blockedURI: event.blockedURI,
  sourceFile: event.sourceFile,
  line: event.lineNumber,
  column: event.columnNumber,
  disposition: event.disposition,
})

export const installDiagnosticListeners = (
  target: DiagnosticListenerTarget,
  report: (record: DiagnosticRecord) => void = reportDiagnostic,
): void => {
  target.addEventListener('error', (event) => report(rendererErrorRecord(event as ErrorEvent)))
  target.addEventListener('unhandledrejection', (event) =>
    report(unhandledRejectionRecord(event as PromiseRejectionEvent)),
  )
  target.addEventListener('securitypolicyviolation', (event) =>
    report(cspViolationRecord(event as SecurityPolicyViolationEvent)),
  )
}
