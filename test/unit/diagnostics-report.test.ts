import type { IpcMainEvent } from 'electron'
import { describe, expect, it, vi } from 'vitest'

import type { LogSink } from '../../src/main/diagnostics/log'
import { registerDiagnosticReports, type DiagnosticReportTransport } from '../../src/main/ipc/diagnostics-report'
import { DiagnosticRecordSchema, type DiagnosticRecord } from '../../src/shared/diagnostics'

const fakeLog = (): LogSink => ({
  start: vi.fn(),
  emit: vi.fn(),
  rendererGone: vi.fn(),
  end: vi.fn(),
  sessionId: 'ses_test',
  file: '/tmp/harnspace/main.log',
})

/** The guard's four conditions: a live main frame on the allowlisted origin of a registered window. */
const eventOf = (isTrusted = true): IpcMainEvent =>
  ({
    sender: { id: 1, mainFrame: { frameTreeNodeId: 7, processId: 3 } },
    senderFrame: isTrusted
      ? { origin: 'app://harnspace', frameTreeNodeId: 7, processId: 3 }
      : { origin: 'https://example.com', frameTreeNodeId: 7, processId: 3 },
  }) as unknown as IpcMainEvent

const createHarness = () => {
  const log = fakeLog()
  const listeners = new Map<string, (event: IpcMainEvent, payload: unknown) => void>()
  const ipcMain: DiagnosticReportTransport = {
    on: (channel, listener) => {
      listeners.set(channel, listener)
    },
  }
  let at = 1_000

  registerDiagnosticReports({
    ipcMain,
    log,
    allowedOrigins: ['app://harnspace'],
    isRegisteredWindow: (id) => id === 1,
    now: () => at,
  })

  return {
    log,
    listener: listeners.get('diagnostics:report'),
    send: (payload: unknown, isTrusted = true) => listeners.get('diagnostics:report')?.(eventOf(isTrusted), payload),
    advance: (milliseconds: number) => {
      at += milliseconds
    },
  }
}

const emitted = (log: LogSink, event: string): readonly unknown[][] =>
  vi.mocked(log.emit).mock.calls.filter(([name]) => name === event) as unknown as unknown[][]

/** Parses the record through the shipped schema, so a fixture cannot drift from it. */
const record = (value: DiagnosticRecord): DiagnosticRecord => DiagnosticRecordSchema.parse(value)

describe('the renderer diagnostics report channel', () => {
  it('registers one fire-and-forget listener on diagnostics:report', () => {
    const harness = createHarness()

    expect(harness.listener).toBeTypeOf('function')
  })

  it('maps a renderer error to one line with its name, message and stack', () => {
    const harness = createHarness()

    harness.send(record({ kind: 'renderer-error', name: 'TypeError', message: 'boom', stack: 'at x (y:1:1)' }))

    expect(emitted(harness.log, 'renderer-error')).toEqual([
      ['renderer-error', { name: 'TypeError', message: 'boom', stack: 'at x (y:1:1)' }],
    ])
  })

  it('maps an unhandled rejection to one line with its message', () => {
    const harness = createHarness()

    harness.send(record({ kind: 'unhandled-rejection', message: 'the promise rejected' }))

    expect(emitted(harness.log, 'unhandled-rejection')).toEqual([
      ['unhandled-rejection', { message: 'the promise rejected' }],
    ])
  })

  it('maps a CSP violation with directive, blocked URI, source, line, column and disposition', () => {
    const harness = createHarness()

    harness.send(
      record({
        kind: 'csp-violation',
        directive: "script-src 'self'",
        blockedURI: 'https://example.com/x.js',
        sourceFile: 'app://harnspace/assets/index.js',
        line: 12,
        column: 4,
        disposition: 'enforce',
      }),
    )

    expect(emitted(harness.log, 'csp-violation')).toEqual([
      [
        'csp-violation',
        {
          directive: "script-src 'self'",
          blockedURI: 'https://example.com/x.js',
          sourceFile: 'app://harnspace/assets/index.js',
          line: 12,
          column: 4,
          disposition: 'enforce',
        },
      ],
    ])
  })

  it('maps a contract violation to the channel and its issue paths', () => {
    const harness = createHarness()

    harness.send(
      record({
        kind: 'contract-violation',
        channel: 'app:state-changed',
        issues: [{ path: 'settings.theme', code: 'invalid_enum_value' }],
      }),
    )

    expect(emitted(harness.log, 'contract-violation')).toEqual([
      ['contract-violation', { channel: 'app:state-changed', issues: ['settings.theme'] }],
    ])
  })

  it('drops an untrusted report without a diagnostic line, and logs the sender', () => {
    const harness = createHarness()

    harness.send(record({ kind: 'unhandled-rejection', message: 'from a stranger' }), false)

    expect(emitted(harness.log, 'unhandled-rejection')).toEqual([])
    expect(emitted(harness.log, 'untrusted-sender')).toEqual([
      ['untrusted-sender', { channel: 'diagnostics:report', origin: 'https://example.com', senderId: 1 }],
    ])
  })

  it('drops a malformed report instead of naming an event from its payload', () => {
    const harness = createHarness()

    harness.send({ kind: 'scan-start', generation: 2 })

    expect(emitted(harness.log, 'scan-start')).toEqual([])
    expect(emitted(harness.log, 'invalid-request')).toHaveLength(1)
  })

  it('writes 100 reports in a window and one suppressed count for the other 50', () => {
    const harness = createHarness()

    for (let index = 0; index < 150; index += 1) {
      harness.send(record({ kind: 'unhandled-rejection', message: `rejection ${index}` }))
    }
    expect(emitted(harness.log, 'unhandled-rejection')).toHaveLength(100)
    expect(emitted(harness.log, 'diagnostic-suppressed')).toEqual([])

    harness.advance(10_000)
    harness.send(record({ kind: 'unhandled-rejection', message: 'after the window' }))

    expect(emitted(harness.log, 'unhandled-rejection')).toHaveLength(101)
    expect(emitted(harness.log, 'diagnostic-suppressed')).toEqual([
      ['diagnostic-suppressed', { kind: 'unhandled-rejection', count: 50 }],
    ])
  })

  it('budgets each kind separately', () => {
    const harness = createHarness()

    for (let index = 0; index < 100; index += 1) {
      harness.send(record({ kind: 'csp-violation', directive: 'img-src', blockedURI: 'x', disposition: 'enforce' }))
    }
    harness.send(record({ kind: 'renderer-error', name: 'Error', message: 'still accepted' }))

    expect(emitted(harness.log, 'csp-violation')).toHaveLength(100)
    expect(emitted(harness.log, 'renderer-error')).toHaveLength(1)
  })
})
