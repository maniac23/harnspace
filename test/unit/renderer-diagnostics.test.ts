import { describe, expect, it, vi } from 'vitest'

import { installDiagnosticListeners, type DiagnosticListenerTarget } from '../../src/renderer/src/diagnostics/listeners'
import type { DiagnosticRecord } from '../../src/shared/diagnostics'

/**
 * The three listeners `renderer-host.md` obliges. Each event becomes exactly
 * one structured record, and the record carries no page URL or file text.
 */
const createTarget = () => {
  const listeners = new Map<string, (event: Event) => void>()
  const target: DiagnosticListenerTarget = {
    addEventListener: (type, listener) => {
      listeners.set(type, listener)
    },
  }
  const report = vi.fn<(record: DiagnosticRecord) => void>()
  installDiagnosticListeners(target, report)

  const fire = (type: string, event: unknown) => listeners.get(type)?.(event as Event)
  return { report, fire }
}

describe('the renderer diagnostic listeners', () => {
  it('reports a renderer error once, with its name, message and stack', () => {
    const { report, fire } = createTarget()
    const error = new TypeError('cannot read properties of undefined')

    fire('error', { error, message: error.message } as ErrorEvent)

    expect(report).toHaveBeenCalledTimes(1)
    expect(report).toHaveBeenCalledWith({
      kind: 'renderer-error',
      name: 'TypeError',
      message: 'cannot read properties of undefined',
      stack: error.stack,
    })
  })

  it('falls back to the event message when no Error object is attached', () => {
    const { report, fire } = createTarget()

    fire('error', { error: null, message: 'Script error.' } as ErrorEvent)

    expect(report).toHaveBeenCalledWith({ kind: 'renderer-error', name: 'Error', message: 'Script error.' })
  })

  it('reports an unhandled rejection once, with the reason’s message', () => {
    const { report, fire } = createTarget()

    fire('unhandledrejection', { reason: new Error('the promise rejected') } as PromiseRejectionEvent)

    expect(report).toHaveBeenCalledTimes(1)
    expect(report).toHaveBeenCalledWith({ kind: 'unhandled-rejection', message: 'the promise rejected' })
  })

  it('does not stringify a rejected object, which could quote user data', () => {
    const { report, fire } = createTarget()

    fire('unhandledrejection', { reason: { secret: 'sk-live' } } as PromiseRejectionEvent)

    expect(report).toHaveBeenCalledWith({ kind: 'unhandled-rejection', message: 'unknown' })
  })

  it('reports a CSP violation once, with every documented field', () => {
    const { report, fire } = createTarget()
    const event = {
      violatedDirective: "script-src 'self'",
      blockedURI: 'https://example.com/x.js',
      sourceFile: 'app://harnspace/assets/index.js',
      lineNumber: 12,
      columnNumber: 4,
      disposition: 'enforce',
    } as SecurityPolicyViolationEvent

    fire('securitypolicyviolation', event)

    expect(report).toHaveBeenCalledTimes(1)
    expect(report).toHaveBeenCalledWith({
      kind: 'csp-violation',
      directive: "script-src 'self'",
      blockedURI: 'https://example.com/x.js',
      sourceFile: 'app://harnspace/assets/index.js',
      line: 12,
      column: 4,
      disposition: 'enforce',
    })
  })
})
