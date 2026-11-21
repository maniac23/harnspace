import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'

import { parse as parseYaml } from 'yaml'

import type { SourceDescriptor, SourceReadResult } from '../../shared/adapters/types'
import type { HomePath, ParsedResource, Problem } from '../../shared/scan'
import { compareBytes, isFinderJunk } from '../fs/naming'
import { displayHomePath, resolveHomePath } from './home-path'
import type { CodecEnvironment } from './types'

/**
 * The `skill-dir` reader every agent that uses the Agent Skills layout shares:
 * one directory per skill holding `SKILL.md`. Per-agent frontmatter rules are
 * the caller's; this only reads the directory, the manifest and the file list.
 *
 * Caps and exclusions are `discovery.md`'s and ADR-0010's: a tree over 5,000
 * files is listed but not hashed, and Finder junk is not part of a skill.
 */

const MAX_FILE_BYTES = 1024 * 1024
const MAX_FILES = 5_000
const MAX_ENTRIES = 10_000
const MANIFEST = 'SKILL.md'

const isWithinDirectory = (candidate: string, root: string): boolean =>
  candidate === root || candidate.startsWith(`${root}${sep}`)

const errorCode = (error: unknown): string | undefined => {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const { code } = error as { code?: unknown }
    if (typeof code === 'string') return code
  }
  return undefined
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

interface WalkResult {
  readonly files: readonly HomePath[]
  readonly problems: readonly Problem[]
}

/**
 * Every file under one skill, as display paths. Symlinks are followed only when
 * they stay inside the source; a cycle or an escape is a Broken resource, not a
 * hang.
 */
const walkFiles = (
  directory: string,
  directoryHome: HomePath,
  sourceRoot: string,
  environment: CodecEnvironment,
): WalkResult => {
  const files: HomePath[] = []
  const problems: Problem[] = []
  const visited = new Set<string>()

  const walk = (absolute: string, display: HomePath): boolean => {
    let signature: string
    try {
      signature = realpathSync(absolute)
    } catch {
      return true
    }
    if (visited.has(signature)) return true
    visited.add(signature)

    let entries: string[]
    try {
      entries = readdirSync(absolute).sort(compareBytes)
    } catch (error) {
      problems.push({
        code: 'unclassified',
        severity: 'resource-broken',
        path: display,
        message: messageOf(error),
      })
      return true
    }

    for (const name of entries) {
      if (isFinderJunk(name)) continue
      if (files.length >= MAX_FILES) {
        problems.push({
          code: 'too-large',
          severity: 'resource-broken',
          path: display,
          message: `more than ${MAX_FILES} files`,
        })
        return false
      }

      const child = join(absolute, name)
      const childDisplay = displayHomePath(environment.home, child)

      let stat
      try {
        stat = lstatSync(child)
      } catch (error) {
        problems.push({
          code: 'unclassified',
          severity: 'resource-broken',
          path: childDisplay,
          message: messageOf(error),
        })
        continue
      }

      if (stat.isSymbolicLink()) {
        let target: string
        try {
          target = realpathSync(child)
        } catch (error) {
          problems.push({
            code: 'escaping-symlink',
            severity: 'resource-broken',
            path: childDisplay,
            message: messageOf(error),
          })
          continue
        }
        if (!isWithinDirectory(target, sourceRoot)) {
          problems.push({
            code: 'escaping-symlink',
            severity: 'resource-broken',
            path: childDisplay,
            message: `resolves outside the source: ${target}`,
          })
          continue
        }
        try {
          stat = statSync(child)
        } catch (error) {
          problems.push({
            code: 'unclassified',
            severity: 'resource-broken',
            path: childDisplay,
            message: messageOf(error),
          })
          continue
        }
      }

      if (stat.isDirectory()) {
        if (!walk(child, childDisplay)) return false
        continue
      }

      files.push(childDisplay)
    }

    return true
  }

  walk(directory, directoryHome)
  return { files, problems }
}

interface ManifestRead {
  readonly name: string
  readonly description?: string
  readonly problem?: Problem
}

const readManifest = (directory: string, environment: CodecEnvironment, entryName: string): ManifestRead => {
  const manifestPath = join(directory, MANIFEST)
  const manifestHome = displayHomePath(environment.home, manifestPath)

  let stat
  try {
    stat = statSync(manifestPath)
  } catch (error) {
    return {
      name: entryName,
      problem: {
        code: errorCode(error) === 'ENOENT' ? 'missing-manifest' : 'unclassified',
        severity: 'resource-broken',
        path: manifestHome,
        message: messageOf(error),
      },
    }
  }

  if (!stat.isFile()) {
    return {
      name: entryName,
      problem: {
        code: 'missing-manifest',
        severity: 'resource-broken',
        path: manifestHome,
        message: `${MANIFEST} is not a file`,
      },
    }
  }

  if (stat.size > MAX_FILE_BYTES) {
    return {
      name: entryName,
      problem: {
        code: 'too-large',
        severity: 'resource-broken',
        path: manifestHome,
        message: `${MANIFEST} is larger than ${MAX_FILE_BYTES} bytes`,
      },
    }
  }

  let buffer: Buffer
  try {
    buffer = readFileSync(manifestPath)
  } catch (error) {
    return {
      name: entryName,
      problem: {
        code: 'unclassified',
        severity: 'resource-broken',
        path: manifestHome,
        message: messageOf(error),
      },
    }
  }

  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch (error) {
    return {
      name: entryName,
      problem: {
        code: 'encoding-invalid',
        severity: 'resource-broken',
        path: manifestHome,
        message: messageOf(error),
      },
    }
  }

  const frontmatter = readFrontmatter(text)
  if (!frontmatter.ok) {
    return {
      name: entryName,
      problem: {
        code: 'parse-error',
        severity: 'resource-broken',
        path: manifestHome,
        message: frontmatter.message,
      },
    }
  }

  const { data } = frontmatter
  if (data.name !== undefined && typeof data.name !== 'string') {
    return {
      name: entryName,
      problem: {
        code: 'parse-error',
        severity: 'resource-broken',
        path: manifestHome,
        message: 'frontmatter name is not a string',
      },
    }
  }
  if (data.description !== undefined && typeof data.description !== 'string') {
    return {
      name: entryName,
      problem: {
        code: 'parse-error',
        severity: 'resource-broken',
        path: manifestHome,
        message: 'frontmatter description is not a string',
      },
    }
  }

  const name = typeof data.name === 'string' && data.name.trim() !== '' ? data.name.trim() : entryName
  const description = typeof data.description === 'string' ? data.description.trim() : undefined

  return description === undefined ? { name } : { name, description }
}

type FrontmatterRead =
  { readonly ok: true; readonly data: Record<string, unknown> } | { readonly ok: false; readonly message: string }

const FRONTMATTER = /^---\r?\n(?:([\s\S]*?)\r?\n)?---(?:\r?\n|$)/

const readFrontmatter = (text: string): FrontmatterRead => {
  const match = FRONTMATTER.exec(text)
  if (match === null) return { ok: false, message: 'SKILL.md has no YAML frontmatter' }

  const body = match[1] ?? ''
  let parsed: unknown
  try {
    parsed = parseYaml(body)
  } catch (error) {
    return { ok: false, message: messageOf(error) }
  }

  if (parsed === null) return { ok: true, data: {} }
  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, message: 'frontmatter is not a mapping' }
  }

  return { ok: true, data: parsed as Record<string, unknown> }
}

/**
 * Read one `skill-dir` source. An unreadable source is a kind problem; a
 * malformed skill is a Broken resource beside its neighbours, never a failed
 * source.
 */
export const readSkillDirectorySource = (source: SourceDescriptor, environment: CodecEnvironment): SourceReadResult => {
  if (source.layout !== 'skill-dir') {
    // The descriptor is data, not disk: a layout this reader cannot implement
    // is a programming error, never a silent empty source.
    throw new Error(`the skill-dir reader cannot read layout: ${source.layout ?? 'none'}`)
  }

  const sourceRoot = resolveHomePath(environment.home, source.path)

  let entries
  try {
    entries = readdirSync(sourceRoot, { withFileTypes: true }).sort((left, right) =>
      compareBytes(left.name, right.name),
    )
  } catch (error) {
    if (errorCode(error) === 'ENOENT') {
      return { sourceId: source.id, status: 'absent', resources: [], problems: [] }
    }
    return {
      sourceId: source.id,
      status: 'unreadable',
      resources: [],
      problems: [
        {
          code: 'source-unreadable',
          severity: 'kind-unavailable',
          path: source.path,
          message: messageOf(error),
        },
      ],
    }
  }

  let realSourceRoot = sourceRoot
  try {
    realSourceRoot = realpathSync(sourceRoot)
  } catch {
    // A vanished source is handled by the per-entry reads below.
  }

  const problems: Problem[] = []
  if (entries.length > MAX_ENTRIES) {
    entries = entries.slice(0, MAX_ENTRIES)
    problems.push({
      code: 'truncated-listing',
      severity: 'kind-partial',
      path: source.path,
      message: `more than ${MAX_ENTRIES} entries; the rest were not listed`,
    })
  }

  const resources: ParsedResource[] = []
  for (const entry of entries) {
    if (isFinderJunk(entry.name)) continue

    const directory = join(sourceRoot, entry.name)
    const directoryHome = displayHomePath(environment.home, directory)
    let isDirectory = entry.isDirectory()
    if (entry.isSymbolicLink()) {
      try {
        isDirectory = statSync(directory).isDirectory()
      } catch {
        isDirectory = false
      }
      if (isDirectory) {
        let target: string
        try {
          target = realpathSync(directory)
        } catch (error) {
          problems.push({
            code: 'escaping-symlink',
            severity: 'resource-broken',
            path: directoryHome,
            message: messageOf(error),
          })
          resources.push({
            agentId: environment.agentId,
            kind: 'skill',
            sourceId: source.id,
            id: entry.name,
            name: entry.name,
            path: directoryHome,
            files: [],
          })
          continue
        }
        if (!isWithinDirectory(target, realSourceRoot)) {
          problems.push({
            code: 'escaping-symlink',
            severity: 'resource-broken',
            path: directoryHome,
            message: `resolves outside the source: ${target}`,
          })
          resources.push({
            agentId: environment.agentId,
            kind: 'skill',
            sourceId: source.id,
            id: entry.name,
            name: entry.name,
            path: directoryHome,
            files: [],
          })
          continue
        }
      }
    }
    if (!isDirectory) continue

    const manifest = readManifest(directory, environment, entry.name)
    const walk = walkFiles(directory, directoryHome, realSourceRoot, environment)
    problems.push(...walk.problems)
    if (manifest.problem !== undefined) problems.push(manifest.problem)

    const resource: ParsedResource = {
      agentId: environment.agentId,
      kind: 'skill',
      sourceId: source.id,
      id: entry.name,
      name: manifest.name,
      path: directoryHome,
      files: [...walk.files],
    }
    resources.push(manifest.description === undefined ? resource : { ...resource, description: manifest.description })
  }

  return { sourceId: source.id, status: 'read', resources, problems }
}
