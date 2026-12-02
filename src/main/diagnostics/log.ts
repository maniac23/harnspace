import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeSync,
} from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'

import { EVENT_LEVELS, type EventFields, type LogEnvelope, type LogEventName, type LogLevel } from './events'
import { scrubText } from './scrub'

const MAX_BYTES = 2 * 1024 * 1024
const MAX_LINE_BYTES = 8 * 1024
const MAX_STRING_LENGTH = 1024
const MAX_FILES = 3
const TAIL_BYTES = 64 * 1024

export interface LogSinkOptions {
  /** The resolved `main.log` path. The directory is created if needed. */
  readonly file: string
  /** Injected so tests can assert the timestamp and the session id. */
  readonly now?: () => Date
  readonly sessionId?: string
  readonly maxBytes?: number
  /** Development-only mirror; a Finder-launched app has no stdout. */
  readonly mirrorToConsole?: boolean
}

export interface LogSink {
  /** Detect an unclean shutdown, then write `session-start`. */
  start(fields: EventFields['session-start']): void
  emit<E extends LogEventName>(event: E, fields: EventFields[E]): void
  /** A clean exit is informational; every other reason is an error. */
  rendererGone(reason: string, exitCode: number): void
  end(reason: EventFields['session-end']['reason']): void
  readonly sessionId: string
  /** The resolved file, so Copy diagnostics reads the tail the sink writes. */
  readonly file: string
}

/**
 * One JSONL file, opened `0600` inside a `0700` directory, rotated at 2 MB × 3.
 * Every append is one open, one write, one close: a held descriptor would follow
 * a rotated inode, and a failed log write must never change an operation's
 * outcome.
 */
export const createLogSink = (options: LogSinkOptions): LogSink => {
  const now = options.now ?? (() => new Date())
  const sessionId = options.sessionId ?? newSessionId(now())
  const maxBytes = options.maxBytes ?? MAX_BYTES
  const shouldMirror = options.mirrorToConsole ?? false
  let hasWarned = false

  const append = (event: LogEventName, fields: object, level?: LogLevel): void => {
    const capped = capStrings(fields)
    const record = {
      v: 1 as const,
      t: now().toISOString(),
      level: level ?? EVENT_LEVELS[event],
      session: sessionId,
      event,
      ...capped.fields,
      ...(capped.isTruncated ? { truncated: true } : {}),
    }
    const line = `${JSON.stringify(record)}\n`

    if (Buffer.byteLength(line, 'utf8') > MAX_LINE_BYTES) {
      warn(`line refused: over ${MAX_LINE_BYTES / 1024} KB after field caps`)
      return
    }

    try {
      ensureLogDirectory(options.file)
      rotateIfNeeded(options.file, Buffer.byteLength(line, 'utf8'), maxBytes)
      appendLine(options.file, line)
    } catch (error) {
      // A log failure cannot be logged. It changes no operation's outcome.
      warn(`append failed: ${error instanceof Error ? error.message : 'unknown'}`)
    }
  }

  const warn = (message: string): void => {
    if (!shouldMirror || hasWarned) return
    hasWarned = true
    console.warn(`[harnspace log] ${message}`)
  }

  return {
    sessionId,
    file: options.file,
    start: (fields) => {
      try {
        const previous = findUnfinishedSession(options.file)
        if (previous !== null) {
          append('unclean-shutdown', { previousSession: previous })
        }
      } catch {
        // Absence is not evidence: a tail that cannot be read writes no marker.
      }
      append('session-start', fields)
    },
    emit: (event, fields) => append(event, fields),
    rendererGone: (reason, exitCode) =>
      append('renderer-gone', { reason, exitCode }, reason === 'clean-exit' ? 'info' : undefined),
    end: (reason) => append('session-end', { reason }),
  }
}

export const newSessionId = (date: Date): string => {
  const time = date.getTime().toString(36).toUpperCase()
  const random = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `ses_${time}${random}`
}

/**
 * A field over 1 KB is cut and the line carries `truncated: true`. The cap is on
 * the value, so the envelope keys and the event name always survive.
 */
/**
 * Scrubbing reaches every string field, because an event's `issues` array and a
 * stack can quote one. The 1 KB cap stays on a top-level field, as before.
 */
const scrubValue = (value: unknown): unknown => {
  if (typeof value === 'string') return scrubText(value)
  if (Array.isArray(value)) return value.map(scrubValue)
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, scrubValue(child)]))
  }
  return value
}

const capStrings = (fields: object): { fields: Record<string, unknown>; isTruncated: boolean } => {
  const capped: Record<string, unknown> = {}
  let isTruncated = false

  for (const [key, value] of Object.entries(fields)) {
    const scrubbed = scrubValue(value)
    if (typeof scrubbed === 'string' && scrubbed.length > MAX_STRING_LENGTH) {
      capped[key] = scrubbed.slice(0, MAX_STRING_LENGTH)
      isTruncated = true
      continue
    }
    capped[key] = scrubbed
  }

  return { fields: capped, isTruncated }
}

/**
 * The newest `session-start` with no `session-end` after it. A first launch, or
 * a tail with no start, returns null: absence is not evidence.
 */
export const findUnfinishedSession = (file: string): string | null => {
  const tail = readTail(file, TAIL_BYTES)
  let latestStart: string | null = null
  let latestStartIndex = -1
  let latestEndIndex = -1

  const lines = tail
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

  lines.forEach((line, index) => {
    try {
      const record = JSON.parse(line) as Partial<LogEnvelope>
      if (typeof record.session !== 'string') return
      if (record.event === 'session-start') {
        latestStart = record.session
        latestStartIndex = index
      }
      if (record.event === 'session-end') latestEndIndex = index
    } catch {
      // A torn or foreign line is dropped, never repaired.
    }
  })

  return latestStart !== null && latestStartIndex > latestEndIndex ? latestStart : null
}

const readTail = (file: string, bytes: number): string => {
  if (!existsSync(file)) return ''

  const size = statSync(file).size
  const start = Math.max(0, size - bytes)
  const length = size - start
  if (length === 0) return ''

  const buffer = Buffer.alloc(length)
  const fd = openSync(file, 'r')
  try {
    readSync(fd, buffer, 0, length, start)
  } finally {
    closeSync(fd)
  }
  return buffer.toString('utf8')
}

/**
 * The snapshot's tail: the last `maxLines` parseable lines, read through the
 * same parser as the session marker. A torn last line is dropped rather than
 * carried to the clipboard (`docs/architecture/diagnostics.md`).
 */
export const readLogTail = (file: string, maxLines: number): string[] => {
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return []
  }

  const valid: string[] = []
  for (const line of text.split('\n')) {
    if (line.length === 0) continue
    try {
      JSON.parse(line)
      valid.push(line)
    } catch {
      // A torn or foreign line is dropped, never repaired.
    }
  }

  return valid.slice(-maxLines)
}

const appendLine = (file: string, line: string): void => {
  const fd = openSync(file, 'a', 0o600)
  try {
    writeSync(fd, line)
  } finally {
    closeSync(fd)
  }
}

/**
 * The directory is 0700 even when something else made it first: a log holds
 * home paths and resource names, and a `0755` directory would expose the name
 * even though the file itself is `0600`.
 */
const ensureLogDirectory = (file: string): void => {
  const directory = dirname(file)
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  try {
    chmodSync(directory, 0o700)
  } catch {
    // Not our directory to tighten; the append below still decides.
  }
}

/**
 * Checked before an append would exceed the cap, so a first line larger than an
 * empty file is written rather than looping. A failed rename keeps appending to
 * the current file: losing a rotation is recoverable, losing the line is not.
 */
const rotateIfNeeded = (file: string, incoming: number, maxBytes: number): void => {
  if (!existsSync(file)) return
  if (statSync(file).size + incoming <= maxBytes) return

  const extension = extname(file)
  const stem = basename(file, extension)
  const directory = dirname(file)
  const version = (index: number): string => join(directory, `${stem}.${index}${extension}`)

  try {
    if (existsSync(version(MAX_FILES - 1))) rmSync(version(MAX_FILES - 1), { force: true })
    for (let index = MAX_FILES - 2; index >= 1; index -= 1) {
      if (existsSync(version(index))) renameSync(version(index), version(index + 1))
    }
    renameSync(file, version(1))
  } catch {
    // Keep appending to the current file.
  }
}
