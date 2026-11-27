import { lstatSync, readdirSync, statSync } from 'node:fs'
import type { Dirent, Stats } from 'node:fs'
import { basename, join, relative, sep } from 'node:path'

import type { SourceDescriptor, SourceReadResult } from '../../shared/adapters/types'
import type { HomePath, ParsedResource, PluginBundle, PluginManifest, Problem } from '../../shared/scan'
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

/** The bundle layout ADR-0015 counts; absent folders and files read as zero. */
const CONTENT_FOLDERS = ['skills', 'commands', 'agents'] as const
const HOOKS_DIRECTORY = 'hooks'
const HOOKS_FILE = 'hooks.json'
const HOOKS_KEY = 'hooks'
const MCP_FILES = ['mcp.json', '.mcp.json'] as const
const MCP_KEY = 'mcpServers'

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
  bundle: PluginBundle | undefined,
): ParsedResource => ({
  agentId: environment.agentId,
  kind: 'plugin',
  sourceId: source.id,
  id,
  name,
  path,
  ...(manifest === undefined ? {} : { manifest }),
  ...(bundle === undefined ? {} : { bundle }),
})

type StatRead =
  | { readonly kind: 'present'; readonly stat: Stats }
  | { readonly kind: 'absent' }
  | { readonly kind: 'failure'; readonly failure: Failure }

const statOf = (absolute: string): StatRead => {
  try {
    return { kind: 'present', stat: statSync(absolute) }
  } catch (error) {
    return isMissing(error)
      ? { kind: 'absent' }
      : { kind: 'failure', failure: { code: 'source-unreadable', message: messageOf(error) } }
  }
}

interface Counted {
  readonly count: number
  readonly failure?: Failure
}

/** Immediate entries, because a bundle folder counts what sits directly in it. */
const countEntries = (directory: string, environment: CodecEnvironment): Counted => {
  const stat = statOf(directory)
  if (stat.kind === 'absent') return { count: 0 }
  if (stat.kind === 'failure') return { count: 0, failure: stat.failure }
  if (!stat.stat.isDirectory()) return { count: 0 }

  const listing = list(directory, environment)
  if (listing.failure !== undefined) return { count: 0, failure: listing.failure }
  return { count: listing.entries.filter((entry) => !isFinderJunk(entry.name)).length }
}

const countJsonKeys = (absolute: string, environment: CodecEnvironment, key: string): Counted => {
  const stat = statOf(absolute)
  if (stat.kind === 'absent') return { count: 0 }
  if (stat.kind === 'failure') return { count: 0, failure: stat.failure }
  if (!stat.stat.isFile()) return { count: 0, failure: { code: 'unclassified', message: 'not a file' } }

  const textRead = environment.cache.read(`text:${absolute}`, () =>
    readTextFile(absolute, environment.caps.maxFileBytes),
  )
  if (!textRead.isOk) return { count: 0, failure: textRead.failure }

  const parsed = environment.cache.read(`config:${absolute}`, () => parseConfig(textRead.text, 'json'))
  if (!parsed.isValid) return { count: 0, failure: { code: 'parse-error', message: parsed.message } }
  if (!isPlainObject(parsed.value)) {
    return { count: 0, failure: { code: 'parse-error', message: 'the file is not an object' } }
  }

  const value = parsed.value[key]
  if (value === undefined) return { count: 0 }
  if (!isPlainObject(value)) {
    return { count: 0, failure: { code: 'parse-error', message: `"${key}" is not an object` } }
  }
  return { count: Object.keys(value).length }
}

interface WalkState {
  fileCount: number
  newestMs: number
}

/**
 * Every file in the bundle, so `modifiedAt` is the newest file time and the
 * cap counts the whole tree. The manifest is one of those files.
 */
const walkBundle = (directory: string, environment: CodecEnvironment, state: WalkState): Failure | undefined => {
  const listing = list(directory, environment)
  if (listing.failure !== undefined) return listing.failure

  for (const entry of listing.entries) {
    if (isFinderJunk(entry.name)) continue
    const absolute = join(directory, entry.name)

    if (entry.isDirectory()) {
      const failure = walkBundle(absolute, environment, state)
      if (failure !== undefined) return failure
      continue
    }
    if (!entry.isFile()) continue

    state.fileCount += 1
    if (state.fileCount > environment.caps.maxFiles) {
      return { code: 'too-large', message: `more than ${environment.caps.maxFiles} files` }
    }

    try {
      const stat = lstatSync(absolute)
      if (stat.mtimeMs > state.newestMs) state.newestMs = stat.mtimeMs
    } catch (error) {
      return { code: 'unclassified', message: messageOf(error) }
    }
  }

  return undefined
}

interface BundleRead {
  readonly bundle?: PluginBundle
  readonly problems: readonly Problem[]
  readonly filesRead: number
}

const readBundle = (pluginDirectory: string, environment: CodecEnvironment): BundleRead => {
  const problems: Problem[] = []
  const contents = { skills: 0, commands: 0, agents: 0, hooks: 0, mcpServers: 0 }

  const record = (failure: Failure, absolute: string): void => {
    problems.push({
      ...failure,
      severity: 'resource-broken',
      path: displayHomePath(environment.home, absolute),
    })
  }

  for (const kind of CONTENT_FOLDERS) {
    const directory = join(pluginDirectory, kind)
    const counted = countEntries(directory, environment)
    if (counted.failure !== undefined) record(counted.failure, directory)
    contents[kind] = counted.count
  }

  const hooksPath = join(pluginDirectory, HOOKS_DIRECTORY, HOOKS_FILE)
  const hooks = countJsonKeys(hooksPath, environment, HOOKS_KEY)
  if (hooks.failure !== undefined) record(hooks.failure, hooksPath)
  contents.hooks = hooks.count

  for (const name of MCP_FILES) {
    const absolute = join(pluginDirectory, name)
    if (statOf(absolute).kind === 'absent') continue
    const mcp = countJsonKeys(absolute, environment, MCP_KEY)
    if (mcp.failure !== undefined) record(mcp.failure, absolute)
    contents.mcpServers = mcp.count
    break
  }

  const state: WalkState = { fileCount: 0, newestMs: 0 }
  const walkFailure = walkBundle(pluginDirectory, environment, state)
  if (walkFailure !== undefined) record(walkFailure, pluginDirectory)

  if (problems.length > 0) return { problems, filesRead: state.fileCount }
  return {
    bundle: { contents, modifiedAt: new Date(state.newestMs).toISOString() },
    problems,
    filesRead: state.fileCount,
  }
}

const readBundles = (source: SourceDescriptor, environment: CodecEnvironment, sourceRoot: string): SourceReadResult => {
  const pluginRoot = source.pluginRoot
  if (pluginRoot === undefined) throw new Error('a bundle source needs pluginRoot')

  const problems: Problem[] = []
  const resources: ParsedResource[] = []
  let listed = 0
  let isTruncated = false
  let filesRead = 0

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
    const bundleRead: BundleRead =
      read.manifest === undefined ? { problems: [], filesRead: 0 } : readBundle(pluginDirectory, environment)
    problems.push(...bundleRead.problems)
    filesRead += bundleRead.filesRead
    resources.push(
      pluginResource(
        environment,
        source,
        id,
        read.manifest?.name ?? fallbackName,
        displayHomePath(environment.home, pluginDirectory),
        read.manifest,
        bundleRead.bundle,
      ),
    )
  }

  return { sourceId: source.id, status: 'read', resources, problems, filesRead }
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
      resources.push(pluginResource(environment, source, entry.name, entry.name, pathHome, undefined, undefined))
      continue
    }

    const extension = entry.name.slice(entry.name.lastIndexOf('.'))
    if (!entry.isFile() || !MODULE_EXTENSIONS.has(extension)) continue

    const name = entry.name.slice(0, -extension.length)
    resources.push(pluginResource(environment, source, entry.name, name, pathHome, undefined, undefined))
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
