import { readdirSync, statSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { basename, join, relative, sep } from 'node:path'

import type { SourceDescriptor, SourceReadResult } from '../../shared/adapters/types'
import type { HomePath, ParsedResource, PluginManifest, Problem } from '../../shared/scan'
import { compareBytes, isFinderJunk } from '../fs/naming'
import { errorCode, messageOf } from '../fs/errors'
import { isCommentsOnlyJsonc, isPlainObject, parseConfig, readKeyPath } from './config-parse'
import { displayHomePath, resolveHomePath } from './home-path'
import { truncatedListing } from './problems'
import { readTextFile } from './read-text'
import type { CodecEnvironment } from './types'

/**
 * The plugin reader. A bundle is a directory reached `pluginRoot.depth` levels
 * below the source and described by its manifest; a module is one entry in a
 * directory, with no manifest to read — OpenCode's JS/TS plugins, which are
 * `summary` detail only. A plugin list is a key path in a config file, which is
 * where OpenCode also names packages (`adapters.md`, footnote 7).
 *
 * A plugin without its manifest is Broken and still listed: a Broken
 * Installation the user cannot see is one they cannot remove.
 */

const MODULE_EXTENSIONS: ReadonlySet<string> = new Set(['.js', '.ts', '.mjs', '.cjs', '.mts', '.cts'])

const isMissing = (error: unknown): boolean => errorCode(error) === 'ENOENT'

interface Failure {
  readonly code: Problem['code']
  readonly message: string
}

interface Listing {
  readonly entries: readonly Dirent[]
  readonly failure?: Failure
}

const readdir = (directory: string): Dirent[] =>
  readdirSync(directory, { withFileTypes: true }).sort((left, right) => compareBytes(left.name, right.name))

const list = (directory: string, environment: CodecEnvironment): Listing =>
  environment.cache.read(`plugin-dir:${directory}`, () => {
    try {
      return { entries: readdir(directory) }
    } catch (error) {
      return {
        entries: [],
        ...(isMissing(error) ? {} : { failure: { code: 'source-unreadable', message: messageOf(error) } }),
      }
    }
  })

interface ManifestRead {
  readonly manifest?: PluginManifest
  readonly failure?: Failure
}

const readManifest = (manifestPath: string, environment: CodecEnvironment): ManifestRead => {
  const textRead = environment.cache.read(`text:${manifestPath}`, () =>
    readTextFile(manifestPath, environment.caps.maxFileBytes),
  )
  if (!textRead.isOk) return { failure: textRead.failure }

  const parsed = environment.cache.read(`config:${manifestPath}`, () => parseConfig(textRead.text, 'json'))
  if (!parsed.isValid) return { failure: { code: 'parse-error', message: parsed.message } }
  if (!isPlainObject(parsed.value)) {
    return { failure: { code: 'parse-error', message: 'the plugin manifest is not an object' } }
  }

  const fields = parsed.value
  for (const field of ['name', 'version', 'description'] as const) {
    if (fields[field] !== undefined && typeof fields[field] !== 'string') {
      return { failure: { code: 'parse-error', message: `manifest ${field} is not a string` } }
    }
  }

  const name = typeof fields.name === 'string' ? fields.name.trim() : ''
  if (name === '') {
    return { failure: { code: 'missing-required-field', message: 'the plugin manifest has no name' } }
  }

  const version = typeof fields.version === 'string' ? fields.version.trim() : undefined
  const description = typeof fields.description === 'string' ? fields.description.trim() : undefined

  return {
    manifest: {
      name,
      ...(version === undefined || version === '' ? {} : { version }),
      ...(description === undefined || description === '' ? {} : { description }),
    },
  }
}

const pluginResource = (
  environment: CodecEnvironment,
  source: SourceDescriptor,
  id: string,
  name: string,
  path: HomePath,
  manifest: PluginManifest | undefined,
): ParsedResource => ({
  agentId: environment.agentId,
  kind: 'plugin',
  sourceId: source.id,
  id,
  name,
  path,
  ...(manifest === undefined ? {} : { manifest }),
})

const readBundles = (source: SourceDescriptor, environment: CodecEnvironment, sourceRoot: string): SourceReadResult => {
  const pluginRoot = source.pluginRoot
  if (pluginRoot === undefined) throw new Error('a bundle source needs pluginRoot')

  const problems: Problem[] = []
  const resources: ParsedResource[] = []
  let listed = 0
  let isTruncated = false

  let level = [sourceRoot]
  for (let depth = 0; depth < pluginRoot.depth; depth += 1) {
    const next: string[] = []

    for (const directory of level) {
      const listing = list(directory, environment)
      const directoryHome = displayHomePath(environment.home, directory)
      if (listing.failure !== undefined) {
        problems.push({ ...listing.failure, severity: 'kind-unavailable', path: directoryHome })
      }

      for (const entry of listing.entries) {
        if (isFinderJunk(entry.name) || !entry.isDirectory()) continue
        if (listed >= environment.caps.maxEntries) {
          isTruncated = true
          break
        }
        listed += 1
        next.push(join(directory, entry.name))
      }
      if (isTruncated) break
    }

    level = next
    if (isTruncated) break
  }

  if (isTruncated) problems.push(truncatedListing(source.path, environment.caps.maxEntries))

  for (const pluginDirectory of level) {
    const manifestPath = join(pluginDirectory, pluginRoot.manifest)
    const manifestHome = displayHomePath(environment.home, manifestPath)
    const read = readManifest(manifestPath, environment)
    if (read.failure !== undefined) {
      problems.push({ ...read.failure, severity: 'resource-broken', path: manifestHome })
    }

    const id = relative(sourceRoot, pluginDirectory).split(sep).join('/')
    const fallbackName = basename(pluginDirectory)
    resources.push(
      pluginResource(
        environment,
        source,
        id,
        read.manifest?.name ?? fallbackName,
        displayHomePath(environment.home, pluginDirectory),
        read.manifest,
      ),
    )
  }

  return { sourceId: source.id, status: 'read', resources, problems }
}

const readModules = (source: SourceDescriptor, environment: CodecEnvironment, sourceRoot: string): SourceReadResult => {
  const listing = list(sourceRoot, environment)
  const problems: Problem[] =
    listing.failure === undefined ? [] : [{ ...listing.failure, severity: 'kind-unavailable', path: source.path }]
  const resources: ParsedResource[] = []
  let isTruncated = false

  for (const entry of listing.entries) {
    if (isFinderJunk(entry.name)) continue
    if (resources.length >= environment.caps.maxEntries) {
      isTruncated = true
      break
    }

    const path = join(sourceRoot, entry.name)
    const pathHome = displayHomePath(environment.home, path)

    if (entry.isDirectory()) {
      resources.push(pluginResource(environment, source, entry.name, entry.name, pathHome, undefined))
      continue
    }

    const extension = entry.name.slice(entry.name.lastIndexOf('.'))
    if (!entry.isFile() || !MODULE_EXTENSIONS.has(extension)) continue

    const name = entry.name.slice(0, -extension.length)
    resources.push(pluginResource(environment, source, entry.name, name, pathHome, undefined))
  }

  if (isTruncated) problems.push(truncatedListing(source.path, environment.caps.maxEntries))

  return { sourceId: source.id, status: 'read', resources, problems }
}

const readPluginList = (
  source: SourceDescriptor,
  environment: CodecEnvironment,
  absolute: string,
): SourceReadResult => {
  const pluginList = source.pluginList
  if (pluginList === undefined) throw new Error('a plugin list source needs pluginList')

  const textRead = environment.cache.read(`text:${absolute}`, () =>
    readTextFile(absolute, environment.caps.maxFileBytes),
  )
  if (!textRead.isOk) {
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [
        {
          code: textRead.failure.code,
          severity: 'kind-unavailable',
          path: source.path,
          message: textRead.failure.message,
        },
      ],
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
      problems: [{ code: 'parse-error', severity: 'kind-unavailable', path: source.path, message: parsed.message }],
    }
  }

  const keyPath = readKeyPath(parsed.value, pluginList)
  if (keyPath.kind === 'absent') return { sourceId: source.id, status: 'read', resources: [], problems: [] }
  if (keyPath.kind === 'invalid' || !Array.isArray(keyPath.value)) {
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [
        {
          code: 'parse-error',
          severity: 'kind-unavailable',
          path: source.path,
          message: keyPath.kind === 'invalid' ? keyPath.message : `"${pluginList}" is not a list`,
        },
      ],
    }
  }

  const pathHome = displayHomePath(environment.home, absolute)
  const names = keyPath.value.filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '')
  const problems: Problem[] =
    names.length > environment.caps.maxEntries ? [truncatedListing(source.path, environment.caps.maxEntries)] : []

  const resources = names.slice(0, environment.caps.maxEntries).map((name): ParsedResource => ({
    agentId: environment.agentId,
    kind: 'plugin',
    sourceId: source.id,
    id: name,
    name: name.trim(),
    path: pathHome,
  }))

  return { sourceId: source.id, status: 'read', resources, problems }
}

export const readPluginSource = (source: SourceDescriptor, environment: CodecEnvironment): SourceReadResult => {
  if (source.kind !== 'plugin') throw new Error(`a plugin reader was given a ${source.kind} source`)

  const sourceRoot = resolveHomePath(environment.home, source.path)

  let stat
  try {
    stat = statSync(sourceRoot)
  } catch (error) {
    if (isMissing(error)) return { sourceId: source.id, status: 'absent', resources: [], problems: [] }
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [
        { code: 'source-unreadable', severity: 'kind-unavailable', path: source.path, message: messageOf(error) },
      ],
    }
  }

  if (source.shape === 'file') {
    if (!stat.isFile()) {
      return {
        sourceId: source.id,
        status: 'unreadable',
        resources: [],
        problems: [
          {
            code: 'source-unreadable',
            severity: 'kind-unavailable',
            path: source.path,
            message: 'the plugin source is not a file',
          },
        ],
      }
    }
    return readPluginList(source, environment, sourceRoot)
  }

  if (!stat.isDirectory()) {
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [
        {
          code: 'source-unreadable',
          severity: 'kind-unavailable',
          path: source.path,
          message: 'the plugin source is not a directory',
        },
      ],
    }
  }

  return source.pluginRoot === undefined
    ? readModules(source, environment, sourceRoot)
    : readBundles(source, environment, sourceRoot)
}
