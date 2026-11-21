import { readFileSync, statSync } from 'node:fs'

import { parse as parseJsonc, printParseErrorCode, type ParseError } from 'jsonc-parser'
import { parse as parseToml } from 'smol-toml'

import type { SourceDescriptor, SourceReadResult } from '../../shared/adapters/types'
import type { HomePath, ParsedResource, Problem } from '../../shared/scan'
import { compareBytes } from '../fs/naming'
import { displayHomePath, resolveHomePath } from './home-path'
import type { CodecEnvironment } from './types'

/**
 * The MCP reader. A config file is a source, its `slice` is the key path to the
 * server map, and every key under it is one entry. The entry's own normalised
 * shape — transport, masking, labels — is [`mcp.md`]'s and lands with #29; this
 * reader only establishes which names exist and where they were read from.
 *
 * A configured file that holds nothing declares no entries and no problem
 * (ADR-0011); content that does not parse is the kind being unavailable.
 */

type SliceRead =
  | { readonly kind: 'absent' }
  | { readonly kind: 'invalid'; readonly message: string }
  | { readonly kind: 'entries'; readonly entries: Record<string, unknown> }

const errorCode = (error: unknown): string | undefined => {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const { code } = error as { code?: unknown }
    if (typeof code === 'string') return code
  }
  return undefined
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

interface ParseOutcome {
  readonly ok: boolean
  readonly value?: unknown
  readonly message?: string
}

const parseConfig = (text: string, format: SourceDescriptor['format']): ParseOutcome => {
  try {
    switch (format) {
      case 'json':
        return { ok: true, value: JSON.parse(text) }
      case 'jsonc': {
        const errors: ParseError[] = []
        const value: unknown = parseJsonc(text, errors, { allowTrailingComma: true })
        if (errors.length > 0) {
          const [first] = errors
          return { ok: false, message: first === undefined ? 'invalid JSONC' : printParseErrorCode(first.error) }
        }
        return { ok: true, value }
      }
      case 'toml':
        return { ok: true, value: parseToml(text) }
      case 'skill-md':
        return { ok: false, message: `a skill format cannot hold MCP entries` }
    }
  } catch (error) {
    return { ok: false, message: messageOf(error) }
  }
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const stripJsonComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')

/**
 * Walk a dotted slice. A missing key is empty — `~/.claude.json` exists on this
 * machine without `mcpServers` and that is not a problem. An unreadable parent
 * is: the file says something none of its entries can be trusted against.
 */
const walkSlice = (value: unknown, slice: string): SliceRead => {
  let current = value
  for (const key of slice.split('.')) {
    if (!isPlainObject(current)) {
      return { kind: 'invalid', message: `"${slice}" is not a map` }
    }
    if (!(key in current)) return { kind: 'absent' }
    current = current[key]
  }

  if (!isPlainObject(current)) {
    return { kind: 'invalid', message: `"${slice}" does not hold a server map` }
  }

  /**
   * OpenCode keeps the deprecated shape directly under `mcp`, beside the
   * current `mcp.servers`. The `servers` key is a container, not a server; the
   * four sources are ordered so a current entry outranks a deprecated one.
   */
  if (slice === 'mcp' && isPlainObject(current.servers)) {
    const legacy = { ...current }
    delete legacy.servers
    return { kind: 'entries', entries: legacy }
  }

  return { kind: 'entries', entries: current }
}

const fileProblem = (
  path: HomePath,
  code: Problem['code'],
  severity: Problem['severity'],
  message: string,
): Problem => ({ code, severity, path, message })

export const readMcpSource = (source: SourceDescriptor, environment: CodecEnvironment): SourceReadResult => {
  if (source.kind !== 'mcp' || source.shape !== 'file' || source.slice === undefined) {
    throw new Error(`an MCP reader was given a ${source.kind}/${source.shape} source`)
  }

  const absolute = resolveHomePath(environment.home, source.path)

  let stat
  try {
    stat = statSync(absolute)
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return { sourceId: source.id, status: 'absent', resources: [], problems: [] }
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [fileProblem(source.path, 'source-unreadable', 'kind-unavailable', messageOf(error))],
    }
  }

  if (!stat.isFile() || stat.size > environment.caps.maxFileBytes) {
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [
        stat.isFile()
          ? fileProblem(
              source.path,
              'too-large',
              'resource-broken',
              `larger than ${environment.caps.maxFileBytes} bytes`,
            )
          : fileProblem(source.path, 'source-unreadable', 'kind-unavailable', 'the MCP source is not a file'),
      ],
    }
  }

  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(absolute))
  } catch (error) {
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [fileProblem(source.path, 'encoding-invalid', 'resource-broken', messageOf(error))],
    }
  }

  if (text.trim() === '') return { sourceId: source.id, status: 'read', resources: [], problems: [] }

  // ADR-0011: a JSONC file holding only comments declares nothing. Removing
  // the two comment forms is enough to tell that apart from a file with content.
  if (source.format === 'jsonc' && stripJsonComments(text).trim() === '') {
    return { sourceId: source.id, status: 'read', resources: [], problems: [] }
  }

  const parsed = parseConfig(text, source.format)
  if (!parsed.ok) {
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [fileProblem(source.path, 'parse-error', 'kind-unavailable', parsed.message ?? 'invalid config')],
    }
  }

  // A JSONC file holding only comments parses to nothing; ADR-0011 makes that
  // an empty source, not a parse error.
  if (parsed.value === undefined || parsed.value === null) {
    return { sourceId: source.id, status: 'read', resources: [], problems: [] }
  }

  const slice = walkSlice(parsed.value, source.slice)
  if (slice.kind === 'absent') return { sourceId: source.id, status: 'read', resources: [], problems: [] }
  if (slice.kind === 'invalid') {
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [fileProblem(source.path, 'parse-error', 'kind-unavailable', slice.message)],
    }
  }

  const pathHome = displayHomePath(environment.home, absolute)
  const problems: Problem[] = []
  const resources: ParsedResource[] = []
  const names = Object.keys(slice.entries).sort(compareBytes)

  if (names.length > environment.caps.maxEntries) {
    problems.push({
      code: 'truncated-listing',
      severity: 'kind-partial',
      path: source.path,
      message: `more than ${environment.caps.maxEntries} entries; the rest were not listed`,
    })
  }

  for (const key of names.slice(0, environment.caps.maxEntries)) {
    const name = key.trim() !== '' ? key.trim() : '(unnamed)'
    resources.push({
      agentId: environment.agentId,
      kind: 'mcp',
      sourceId: source.id,
      id: key,
      name,
      path: pathHome,
    })
  }

  return { sourceId: source.id, status: 'read', resources, problems }
}
