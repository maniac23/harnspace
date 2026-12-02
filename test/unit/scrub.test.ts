import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { normaliserFor } from '../../src/main/adapters/mcp-normaliser'
import { createLogSink, type LogSink } from '../../src/main/diagnostics/log'
import { registerMaskedLiteral, resetScrubSet } from '../../src/main/diagnostics/scrub'
import type { SourceDescriptor } from '../../src/shared/adapters/types'

const temporary: string[] = []

const fixtureFile = (): string => {
  const directory = mkdtempSync(join(tmpdir(), 'harnspace-scrub-'))
  temporary.push(directory)
  return join(directory, 'main.log')
}

const sinkFor = (file: string): LogSink =>
  createLogSink({ file, now: () => new Date('2026-11-21T10:00:00.000Z'), sessionId: 'ses_scrub' })

const written = (file: string): Record<string, unknown>[] =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>)

const codexSource: SourceDescriptor = {
  id: 'mcp-native',
  kind: 'mcp',
  path: '~/.codex/config.toml',
  role: 'native',
  shape: 'file',
  format: 'toml',
  slice: 'mcp_servers',
}

afterEach(() => {
  resetScrubSet()
  for (const directory of temporary.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('the log scrub set', () => {
  it('redacts a registered literal in every string field, including the stack', () => {
    const file = fixtureFile()
    const sink = sinkFor(file)
    registerMaskedLiteral('sk-live-0123456789')

    sink.emit('handler-error', {
      channel: 'scan',
      code: 'internal',
      message: 'read failed for sk-live-0123456789',
      stack: 'at read (sk-live-0123456789:1:1)',
    })

    const [record] = written(file)
    expect(record).toMatchObject({
      message: 'read failed for [redacted]',
      stack: 'at read ([redacted]:1:1)',
    })
  })

  it('registers an env value of eight characters or more, and nothing else', () => {
    const file = fixtureFile()
    normaliserFor('codex')(
      'server',
      {
        command: 'run',
        env: { TOKEN: 'sk-live-0123456789', SHORT: '1234567' },
        oauth: { client_secret: 'extra-secret-0123456789' },
      },
      codexSource,
    )

    const sink = sinkFor(file)
    sink.emit('handler-error', {
      channel: 'scan',
      code: 'internal',
      message: 'sk-live-0123456789 / 1234567 / extra-secret-0123456789 / run',
    })

    const [record] = written(file)
    expect(record?.message).toBe('[redacted] / 1234567 / extra-secret-0123456789 / run')
  })

  it('scrubs the longest registered value first, leaving no tail behind', () => {
    const file = fixtureFile()
    registerMaskedLiteral('secret12')
    registerMaskedLiteral('secret1234')

    const sink = sinkFor(file)
    sink.emit('handler-error', { channel: 'scan', code: 'internal', message: 'value secret1234' })

    expect(written(file)[0]?.message).toBe('value [redacted]')
  })

  it('registers a literal from a malformed env field so it cannot reach the log', () => {
    const file = fixtureFile()
    normaliserFor('codex')('server', { command: 'run', env: 'malformed-env-0123456789' }, codexSource)

    const sink = sinkFor(file)
    sink.emit('handler-error', { channel: 'scan', code: 'internal', message: 'malformed-env-0123456789' })

    expect(written(file)[0]?.message).toBe('[redacted]')
  })
})
