import { readdirSync, readFileSync, statSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { basename, join, relative, sep } from 'node:path'

import type { SourceDescriptor, SourceReadResult } from '../../shared/adapters/types'
import type { HomePath, ParsedResource, PluginManifest, Problem } from '../../shared/scan'
import { compareBytes, isFinderJunk } from '../fs/naming'
import { displayHomePath, resolveHomePath } from './home-path'
import type { CodecEnvironment } from './types'

/**
 * The plugin reader. A bundle is a directory reached `pluginRoot.depth` levels
 * below the source and described by its manifest; a module is one entry in a
 * directory, with no manifest to read — OpenCode's JS/TS plugins, which are
 * `summary` detail only (`adapters.md`, footnote 7).
 *
 * A plugin without its manifest is Broken and still listed: a Broken
 * Installation the user cannot see is one they cannot remove.
 */

const MODULE_EXTENSIONS = new Set(['.js', '.ts', '.mjs', '.cjs', '.mts', '.cts'])

const errorCode = (error: unknown): string | undefined => {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const { code } = error as { code?: unknown }
    if (typeof code === 'string') return code
  }
  return undefined
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

interface ManifestRead {
  readonly manifest?: PluginManifest
  readonly problem?: Problem
}

const readManifest = (manifestPath: string, environment: CodecEnvironment): ManifestRead => {
  const display = displayHomePath(environment.home, manifestPath)

  let stat
  try {
    stat = statSync(manifestPath)
  } catch (error) {
    return {
      problem: {
        code: errorCode(error) === 'ENOENT' ? 'missing-manifest' : 'unclassified',
        severity: 'resource-broken',
        path: display,
        message: messageOf(error),
      },
    }
  }

  if (!stat.isFile()) {
    return {
      problem: {
        code: 'missing-manifest',
        severity: 'resource-broken',
        path: display,
        message: 'the plugin manifest is not a file',
      },
    }
  }

  if (stat.size > environment.caps.maxFileBytes) {
    return {
      problem: {
        code: 'too-large',
        severity: 'resource-broken',
        path: display,
        message: `the plugin manifest is larger than ${environment.caps.maxFileBytes} bytes`,
      },
    }
  }

  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(manifestPath))
  } catch (error) {
    return {
      problem: {
        code: 'encoding-invalid',
        severity: 'resource-broken',
        path: display,
        message: messageOf(error),
      },
    }
  }

  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (error) {
    return {
      problem: { code: 'parse-error', severity: 'resource-broken', path: display, message: messageOf(error) },
    }
  }

  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return {
      problem: {
        code: 'parse-error',
        severity: 'resource-broken',
        path: display,
        message: 'the plugin manifest is not an object',
      },
    }
  }

  const fields = data as Record<string, unknown>
  for (const field of ['name', 'version', 'description'] as const) {
    if (fields[field] !== undefined && typeof fields[field] !== 'string') {
      return {
        problem: {
          code: 'parse-error',
          severity: 'resource-broken',
          path: display,
          message: `manifest ${field} is not a string`,
        },
      }
    }
  }

  const name = typeof fields.name === 'string' ? fields.name.trim() : ''
  if (name === '') {
    return {
      problem: {
        code: 'missing-required-field',
        severity: 'resource-broken',
        path: display,
        message: 'the plugin manifest has no name',
      },
    }
  }

  const version = typeof fields.version === 'string' ? fields.version.trim() : undefined
  const description = typeof fields.description === 'string' ? fields.description.trim() : undefined

  const manifest: PluginManifest = {
    name,
    ...(version === undefined || version === '' ? {} : { version }),
    ...(description === undefined || description === '' ? {} : { description }),
  }

  return { manifest }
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

interface Listing {
  readonly entries: readonly Dirent[]
  readonly problem?: Problem
}

const list = (directory: string, environment: CodecEnvironment, path: HomePath): Listing => {
  try {
    return {
      entries: readdirSync(directory, { withFileTypes: true }).sort((left, right) =>
        compareBytes(left.name, right.name),
      ),
    }
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return { entries: [] }
    return {
      entries: [],
      problem: {
        code: 'source-unreadable',
        severity: 'kind-unavailable',
        path,
        message: messageOf(error),
      },
    }
  }
}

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
      const directoryHome = displayHomePath(environment.home, directory)
      const listing = list(directory, environment, directoryHome)
      if (listing.problem !== undefined) problems.push(listing.problem)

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

  if (isTruncated) {
    problems.push({
      code: 'truncated-listing',
      severity: 'kind-partial',
      path: source.path,
      message: `more than ${environment.caps.maxEntries} entries; the rest were not listed`,
    })
  }

  for (const pluginDirectory of level) {
    const manifestPath = join(pluginDirectory, pluginRoot.manifest)
    const manifest = readManifest(manifestPath, environment)
    if (manifest.problem !== undefined) problems.push(manifest.problem)

    const id = relative(sourceRoot, pluginDirectory).split(sep).join('/')
    const fallbackName = basename(pluginDirectory)
    resources.push(
      pluginResource(
        environment,
        source,
        id,
        manifest.manifest?.name ?? fallbackName,
        displayHomePath(environment.home, pluginDirectory),
        manifest.manifest,
      ),
    )
  }

  return { sourceId: source.id, status: 'read', resources, problems }
}

const readModules = (source: SourceDescriptor, environment: CodecEnvironment, sourceRoot: string): SourceReadResult => {
  const listing = list(sourceRoot, environment, source.path)
  const problems: Problem[] = listing.problem === undefined ? [] : [listing.problem]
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

  if (isTruncated) {
    problems.push({
      code: 'truncated-listing',
      severity: 'kind-partial',
      path: source.path,
      message: `more than ${environment.caps.maxEntries} entries; the rest were not listed`,
    })
  }

  return { sourceId: source.id, status: 'read', resources, problems }
}

export const readPluginSource = (source: SourceDescriptor, environment: CodecEnvironment): SourceReadResult => {
  if (source.kind !== 'plugin' || source.shape !== 'dir') {
    throw new Error(`a plugin reader was given a ${source.kind}/${source.shape} source`)
  }

  const sourceRoot = resolveHomePath(environment.home, source.path)

  let stat
  try {
    stat = statSync(sourceRoot)
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return { sourceId: source.id, status: 'absent', resources: [], problems: [] }
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [
        { code: 'source-unreadable', severity: 'kind-unavailable', path: source.path, message: messageOf(error) },
      ],
    }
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
