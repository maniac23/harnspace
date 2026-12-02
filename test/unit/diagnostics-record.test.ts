import { describe, expect, it } from 'vitest'

import { DiagnosticRecordSchema } from '../../src/shared/diagnostics'

/**
 * The wire union `ipc.md` defines. Main parses every report with this schema,
 * so these are the four shapes that can reach the sink and nothing else.
 */
describe('the diagnostic record union', () => {
  it('accepts each of the four documented records', () => {
    const records = [
      {
        kind: 'csp-violation',
        directive: "script-src 'self'",
        blockedURI: 'https://example.com/x.js',
        sourceFile: 'app://harnspace/assets/index.js',
        line: 12,
        column: 4,
        disposition: 'enforce',
      },
      { kind: 'renderer-error', name: 'TypeError', message: 'cannot read x', stack: 'at a (b:1:1)' },
      { kind: 'unhandled-rejection', message: 'the promise rejected' },
      {
        kind: 'contract-violation',
        channel: 'app:state-changed',
        issues: [{ path: 'settings.theme', code: 'invalid_enum_value' }],
      },
    ]

    for (const record of records) {
      expect(DiagnosticRecordSchema.safeParse(record).success, JSON.stringify(record)).toBe(true)
    }
  })

  it('refuses a free-form event name, so the renderer cannot name a log line', () => {
    expect(DiagnosticRecordSchema.safeParse({ kind: 'scan-start', generation: 2 }).success).toBe(false)
  })

  it('refuses an unknown key, a negative position and an issue without a code', () => {
    expect(DiagnosticRecordSchema.safeParse({ kind: 'unhandled-rejection', message: 'x', reticle: true }).success).toBe(
      false,
    )
    expect(
      DiagnosticRecordSchema.safeParse({
        kind: 'csp-violation',
        directive: "script-src 'self'",
        blockedURI: 'inline',
        line: -1,
        disposition: 'enforce',
      }).success,
    ).toBe(false)
    expect(
      DiagnosticRecordSchema.safeParse({
        kind: 'contract-violation',
        channel: 'app:state',
        issues: [{ path: 'revision' }],
      }).success,
    ).toBe(false)
  })
})
