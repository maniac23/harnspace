import { statSync } from 'node:fs'

import type { SourceDescriptor, SourceReadResult } from '../../shared/adapters/types'
import type { HomePath, ParsedResource, Problem } from '../../shared/scan'
import { compareBytes } from '../fs/naming'
import { errorCode, messageOf } from '../fs/errors'
import { isCommentsOnlyJsonc, isPlainObject, parseConfig, readKeyPath } from './config-parse'
import { displayHomePath, resolveHomePath } from './home-path'
import type { NormaliseMcpEntry } from './mcp-normaliser'
import { invalidEntry, truncatedListing } from './problems'
import { readTextFile } from './read-text'
import type { CodecEnvironment } from './types'

/**
 * The MCP reader. A config file is a source, its `slice` is the key path to the
 * server map, and every key under it is one entry. Each entry goes through the
 * agent's own normaliser, so the transport and every masked value are decided
 * once, before the resource enters the scan result.
 *
 * A configured file that holds nothing declares no entries and no problem
 * (ADR-0011); content that does not parse is the kind being unavailable.
 */

const fileProblem = (
  path: HomePath,
  code: Problem['code'],
  severity: Problem['severity'],
  message: string,
): Problem => ({ code, severity, path, message })

export const readMcpSource = (
  source: SourceDescriptor,
  environment: CodecEnvironment,
  normalise: NormaliseMcpEntry,
): SourceReadResult => {
  if (source.kind !== 'mcp' || source.shape !== 'file' || source.slice === undefined) {
    throw new Error(`an MCP reader was given a ${source.kind}/${source.shape} source`)
  }

  const absolute = resolveHomePath(environment.home, source.path)

  try {
    if (!statSync(absolute).isFile()) {
      return {
        sourceId: source.id,
        status: 'unreadable',
        resources: [],
        problems: [fileProblem(source.path, 'source-unreadable', 'kind-unavailable', 'the MCP source is not a file')],
      }
    }
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return { sourceId: source.id, status: 'absent', resources: [], problems: [] }
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [fileProblem(source.path, 'source-unreadable', 'kind-unavailable', messageOf(error))],
    }
  }

  const textRead = environment.cache.read(`text:${absolute}`, () =>
    readTextFile(absolute, environment.caps.maxFileBytes),
  )
  if (!textRead.isOk) {
    const severity =
      textRead.failure.code === 'too-large' || textRead.failure.code === 'encoding-invalid'
        ? 'resource-broken'
        : 'kind-unavailable'
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [fileProblem(source.path, textRead.failure.code, severity, textRead.failure.message)],
    }
  }

  const { text } = textRead
  if (text.trim() === '') return { sourceId: source.id, status: 'read', resources: [], problems: [] }
  if (source.format === 'jsonc' && isCommentsOnlyJsonc(text)) {
    return { sourceId: source.id, status: 'read', resources: [], problems: [] }
  }

  const parsed = environment.cache.read(`config:${absolute}`, () => parseConfig(text, source.format))
  if (!parsed.isValid) {
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [fileProblem(source.path, 'parse-error', 'kind-unavailable', parsed.message)],
    }
  }

  const slice = readKeyPath(parsed.value, source.slice)
  if (slice.kind === 'absent') return { sourceId: source.id, status: 'read', resources: [], problems: [] }
  if (slice.kind === 'invalid' || !isPlainObject(slice.value)) {
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [
        fileProblem(
          source.path,
          'parse-error',
          'kind-unavailable',
          slice.kind === 'invalid' ? slice.message : `"${source.slice}" does not hold a server map`,
        ),
      ],
    }
  }

  /**
   * OpenCode keeps the deprecated shape directly under `mcp`, beside the
   * current `mcp.servers`. Which keys are containers is the descriptor's data,
   * not the extractor's knowledge of one agent.
   */
  const entries = { ...slice.value }
  for (const key of source.exclude ?? []) delete entries[key]

  const pathHome = displayHomePath(environment.home, absolute)
  const problems: Problem[] = []
  const resources: ParsedResource[] = []
  const names = Object.keys(entries).sort(compareBytes)

  if (names.length > environment.caps.maxEntries) {
    problems.push(truncatedListing(source.path, environment.caps.maxEntries))
  }

  for (const key of names.slice(0, environment.caps.maxEntries)) {
    const entry = normalise(key, entries[key], source)
    if (entry.transport === 'unknown') problems.push(invalidEntry(source.path, key, entry.name))

    resources.push({
      agentId: environment.agentId,
      kind: 'mcp',
      sourceId: source.id,
      id: key,
      name: key.trim() !== '' ? key.trim() : '(unnamed)',
      path: pathHome,
      mcp: entry,
    })
  }

  return { sourceId: source.id, status: 'read', resources, problems }
}
