import { appendFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createLogSink, findUnfinishedSession, type LogSink } from '../../src/main/diagnostics/log'

const temporary: string[] = []
const fixedNow = (): Date => new Date('2026-11-18T09:30:11.482Z')

const fixtureFile = (): string => {
  const directory = mkdtempSync(join(tmpdir(), 'agent-hub-log-'))
  temporary.push(directory)
  return join(directory, 'logs', 'main.log')
}

const sessionStart = {
  appVersion: '0.0.0',
  electron: '45.3.3',
  chromium: '156.0.8078.80',
  node: '24.22.2',
  macOS: '26.1',
  arch: 'arm64',
  locale: 'en-US',
  isPackaged: true,
} as const

const lines = (file: string): Record<string, unknown>[] =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.length > 0)
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as Record<string, unknown>]
      } catch {
        return []
      }
    })

const startSink = (file: string, sessionId: string): LogSink => createLogSink({ file, now: fixedNow, sessionId })

afterEach(() => {
  for (const directory of temporary.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('the log sink', () => {
  it('writes the session marker at the documented path, mode 0600 inside 0700', () => {
    const file = fixtureFile()
    const sink = startSink(file, 'ses_first')
    sink.start(sessionStart)

    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(statSync(join(file, '..')).mode & 0o777).toBe(0o700)

    const written = lines(file)
    expect(written).toHaveLength(1)
    expect(written[0]).toMatchObject({
      v: 1,
      t: '2026-11-18T09:30:11.482Z',
      level: 'info',
      session: 'ses_first',
      event: 'session-start',
      appVersion: '0.0.0',
      isPackaged: true,
    })
    expect(findUnfinishedSession(file)).toBe('ses_first')
  })

  it('writes exactly one session-start per launch', () => {
    const file = fixtureFile()
    const sink = startSink(file, 'ses_one')
    sink.start(sessionStart)
    sink.emit('second-instance', {})
    sink.end('quit')

    const next = startSink(file, 'ses_two')
    next.start(sessionStart)

    expect(lines(file).filter((line) => line.event === 'session-start')).toHaveLength(2)
    expect(lines(file).filter((line) => line.event === 'session-end')).toHaveLength(1)
  })

  it('derives an unclean shutdown from the newest start with no end after it', () => {
    const file = fixtureFile()
    const first = startSink(file, 'ses_unfinished')
    first.start(sessionStart)

    const second = startSink(file, 'ses_next')
    second.start(sessionStart)

    const written = lines(file)
    expect(written.map((line) => line.event)).toEqual(['session-start', 'unclean-shutdown', 'session-start'])
    expect(written[1]).toMatchObject({ level: 'warn', previousSession: 'ses_unfinished' })
  })

  it('writes no unclean-shutdown after a clean pair or on a first launch', () => {
    const file = fixtureFile()
    const first = startSink(file, 'ses_clean')
    first.start(sessionStart)
    first.end('quit')

    const second = startSink(file, 'ses_after')
    second.start(sessionStart)

    expect(lines(file).filter((line) => line.event === 'unclean-shutdown')).toHaveLength(0)
    expect(findUnfinishedSession(file)).toBe('ses_after')
  })

  it('never keeps more than three files when rotation is continuous', () => {
    const file = fixtureFile()
    const sink = createLogSink({ file, now: fixedNow, sessionId: 'ses_rotate', maxBytes: 1 })
    sink.start(sessionStart)
    for (let index = 0; index < 6; index += 1) sink.emit('second-instance', {})

    expect(readdirSync(join(file, '..')).sort()).toEqual(['main.1.log', 'main.2.log', 'main.log'])
    expect(existsSync(file)).toBe(true)
  })

  it('caps a string field at 1 KB and marks the line truncated', () => {
    const file = fixtureFile()
    const sink = startSink(file, 'ses_cap')
    sink.emit('handler-error', {
      channel: 'app:state',
      code: 'internal',
      message: 'x'.repeat(2000),
    })

    const [record] = lines(file)
    expect(record).toMatchObject({ truncated: true, message: 'x'.repeat(1024) })
  })

  it('drops a torn last line and never repairs the file', () => {
    const file = fixtureFile()
    const sink = startSink(file, 'ses_torn')
    sink.start(sessionStart)
    appendFileSync(file, '{"v":1,"event":"sess')

    expect(lines(file)).toHaveLength(1)
    expect(() => findUnfinishedSession(file)).not.toThrow()
  })

  it('imports no network module', () => {
    const source = readFileSync(join(process.cwd(), 'src/main/diagnostics/log.ts'), 'utf8')
    const imports = [...source.matchAll(/from '([^']+)'/g)].map((match) => match[1])
    expect(imports.filter((specifier) => specifier?.startsWith('node:'))).toEqual(['node:fs', 'node:path'])
    expect(imports).not.toContain('electron')
  })
})
