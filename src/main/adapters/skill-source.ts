import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { basename, join, sep } from 'node:path'

import { parse as parseYaml } from 'yaml'

import type { SourceDescriptor, SourceReadResult } from '../../shared/adapters/types'
import type { HomePath, ParsedResource, Problem } from '../../shared/scan'
import { compareBytes, isFinderJunk } from '../fs/naming'
import { displayHomePath, resolveHomePath } from './home-path'
import type { CodecEnvironment } from './types'

/**
 * The two skill readers. `skill-dir` is one directory per skill holding
 * `SKILL.md`; `flat-or-nested` is OpenCode's either/or — a flat `<id>.md` at
 * the source root, or `<dir>/SKILL.md` nested up to six levels. Per-agent
 * frontmatter rules are the caller's; these only read the tree, the manifest
 * and the file list.
 *
 * Caps and exclusions are `discovery.md`'s and ADR-0010's: a tree over the cap
 * is listed but not hashed, entries over the listing cap are a partial kind,
 * and Finder junk is not part of a skill.
 */

const MANIFEST = 'SKILL.md'
const FLAT = '.md'
const MAX_NESTING = 6

/** What each agent requires of a manifest and a directory name (`adapters.md`). */
export interface SkillRules {
  readonly requiredName: boolean
  readonly requiredDescription: boolean
  /** Cursor and Copilot require frontmatter `name` to equal the folder. */
  readonly nameMatchesDirectory: boolean
  /** Copilot additionally requires lowercase and at most 64 characters. */
  readonly nameLowercaseAndShort: boolean
}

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
      if (files.length >= environment.caps.maxFiles) {
        problems.push({
          code: 'too-large',
          severity: 'resource-broken',
          path: display,
          message: `more than ${environment.caps.maxFiles} files`,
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

type FrontmatterRead =
  { readonly ok: true; readonly data: Record<string, unknown> } | { readonly ok: false; readonly message: string }

const FRONTMATTER = /^---\r?\n(?:([\s\S]*?)\r?\n)?---(?:\r?\n|$)/

const readFrontmatter = (text: string): FrontmatterRead => {
  const match = FRONTMATTER.exec(text)
  if (match === null) return { ok: false, message: 'the file has no YAML frontmatter' }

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
 * Read one manifest. Parsing failures are Broken resources; the per-agent field
 * rules are applied here so a missing name on Codex and a folder mismatch on
 * Cursor are the same shape of fact.
 */
const readManifestAt = (
  manifestPath: string,
  entryName: string,
  environment: CodecEnvironment,
  rules: SkillRules,
  label = MANIFEST,
): ManifestRead => {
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
        message: `${label} is not a file`,
      },
    }
  }

  if (stat.size > environment.caps.maxFileBytes) {
    return {
      name: entryName,
      problem: {
        code: 'too-large',
        severity: 'resource-broken',
        path: manifestHome,
        message: `${label} is larger than ${environment.caps.maxFileBytes} bytes`,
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

  const declared = typeof data.name === 'string' ? data.name.trim() : ''
  const description = typeof data.description === 'string' ? data.description.trim() : undefined
  const name = declared !== '' ? declared : entryName

  if (rules.requiredName && declared === '') {
    return { name, problem: fieldProblem(manifestHome, 'name', label) }
  }
  if (rules.requiredDescription && (description === undefined || description === '')) {
    return { name, problem: fieldProblem(manifestHome, 'description', label) }
  }
  if (rules.nameMatchesDirectory && declared !== '' && declared !== entryName) {
    return {
      name,
      problem: {
        code: 'name-mismatch',
        severity: 'resource-broken',
        path: manifestHome,
        message: `frontmatter name "${declared}" does not match the directory "${entryName}"`,
      },
    }
  }
  if (
    rules.nameLowercaseAndShort &&
    declared !== '' &&
    (declared !== declared.toLowerCase() || [...declared].length > 64)
  ) {
    return {
      name,
      problem: {
        code: 'name-mismatch',
        severity: 'resource-broken',
        path: manifestHome,
        message: 'a Copilot skill name is lowercase and at most 64 characters',
      },
    }
  }

  return description === undefined ? { name } : { name, description }
}

const fieldProblem = (path: HomePath, field: 'name' | 'description', label: string): Problem => ({
  code: 'missing-required-field',
  severity: 'resource-broken',
  path,
  message: `${label} has no ${field}`,
})

const skillResource = (
  environment: CodecEnvironment,
  source: SourceDescriptor,
  id: string,
  name: string,
  path: HomePath,
  files: readonly HomePath[],
  description?: string,
): ParsedResource => {
  const resource: ParsedResource = {
    agentId: environment.agentId,
    kind: 'skill',
    sourceId: source.id,
    id,
    name,
    path,
    files: [...files],
  }
  return description === undefined ? resource : { ...resource, description }
}

const readListing = (
  root: string,
  source: SourceDescriptor,
): { readonly status: 'absent' | 'unreadable'; readonly result: SourceReadResult } | { readonly entries: Dirent[] } => {
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true }).sort((left, right) => compareBytes(left.name, right.name))
  } catch (error) {
    if (errorCode(error) === 'ENOENT') {
      return {
        status: 'absent',
        result: { sourceId: source.id, status: 'absent', resources: [], problems: [] },
      }
    }
    return {
      status: 'unreadable',
      result: {
        sourceId: source.id,
        status: 'unreadable',
        resources: [],
        problems: [
          { code: 'source-unreadable', severity: 'kind-unavailable', path: source.path, message: messageOf(error) },
        ],
      },
    }
  }

  return { entries }
}

const truncation = (source: SourceDescriptor, limit: number): Problem => ({
  code: 'truncated-listing',
  severity: 'kind-partial',
  path: source.path,
  message: `more than ${limit} entries; the rest were not listed`,
})

const readSkillDirectorySource = (
  source: SourceDescriptor,
  environment: CodecEnvironment,
  rules: SkillRules,
): SourceReadResult => {
  const sourceRoot = resolveHomePath(environment.home, source.path)
  const listing = readListing(sourceRoot, source)
  if ('result' in listing) return listing.result

  let entries = listing.entries
  let realSourceRoot = sourceRoot
  try {
    realSourceRoot = realpathSync(sourceRoot)
  } catch {
    // A vanished source is handled by the per-entry reads below.
  }

  const problems: Problem[] = []
  if (entries.length > environment.caps.maxEntries) {
    entries = entries.slice(0, environment.caps.maxEntries)
    problems.push(truncation(source, environment.caps.maxEntries))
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
          resources.push(skillResource(environment, source, entry.name, entry.name, directoryHome, []))
          continue
        }
        if (!isWithinDirectory(target, realSourceRoot)) {
          problems.push({
            code: 'escaping-symlink',
            severity: 'resource-broken',
            path: directoryHome,
            message: `resolves outside the source: ${target}`,
          })
          resources.push(skillResource(environment, source, entry.name, entry.name, directoryHome, []))
          continue
        }
      }
    }
    if (!isDirectory) continue

    const manifest = readManifestAt(join(directory, MANIFEST), entry.name, environment, rules)
    const walk = walkFiles(directory, directoryHome, realSourceRoot, environment)
    problems.push(...walk.problems)
    if (manifest.problem !== undefined) problems.push(manifest.problem)

    resources.push(
      skillResource(environment, source, entry.name, manifest.name, directoryHome, walk.files, manifest.description),
    )
  }

  return { sourceId: source.id, status: 'read', resources, problems }
}

interface Budget {
  entries: number
  truncated: boolean
}

/**
 * OpenCode reads a flat `<id>.md` at the source root or a `<dir>/SKILL.md`
 * nested up to six levels. A directory without `SKILL.md` is an organisational
 * folder, not a Broken skill, so this reader never reports `missing-manifest`.
 */
const readFlatOrNestedSkillSource = (
  source: SourceDescriptor,
  environment: CodecEnvironment,
  rules: SkillRules,
): SourceReadResult => {
  const sourceRoot = resolveHomePath(environment.home, source.path)
  const listing = readListing(sourceRoot, source)
  if ('result' in listing) return listing.result

  let realSourceRoot = sourceRoot
  try {
    realSourceRoot = realpathSync(sourceRoot)
  } catch {
    // A vanished source is handled by the per-entry reads below.
  }

  const resources: ParsedResource[] = []
  const problems: Problem[] = []
  const budget: Budget = { entries: 0, truncated: false }

  const take = <T>(items: T[]): T[] => {
    const remaining = environment.caps.maxEntries - budget.entries
    if (items.length > remaining) {
      budget.truncated = true
      items = items.slice(0, Math.max(remaining, 0))
    }
    budget.entries += items.length
    return items
  }

  const visitSkillDirectory = (directory: string, depth: number): void => {
    const directoryHome = displayHomePath(environment.home, directory)

    let manifestStat
    try {
      manifestStat = statSync(join(directory, MANIFEST))
    } catch {
      manifestStat = undefined
    }

    if (manifestStat?.isFile() === true) {
      const entryName = basename(directory)
      const manifest = readManifestAt(join(directory, MANIFEST), entryName, environment, rules)
      const walk = walkFiles(directory, directoryHome, realSourceRoot, environment)
      problems.push(...walk.problems)
      if (manifest.problem !== undefined) problems.push(manifest.problem)
      resources.push(
        skillResource(environment, source, entryName, manifest.name, directoryHome, walk.files, manifest.description),
      )
      return
    }

    if (depth >= MAX_NESTING) return

    let entries
    try {
      entries = readdirSync(directory, { withFileTypes: true }).sort((left, right) =>
        compareBytes(left.name, right.name),
      )
    } catch (error) {
      problems.push({
        code: 'source-unreadable',
        severity: 'kind-unavailable',
        path: directoryHome,
        message: messageOf(error),
      })
      return
    }

    for (const entry of take(entries)) {
      if (isFinderJunk(entry.name)) continue
      if (!entry.isDirectory()) continue

      const child = join(directory, entry.name)
      const childHome = displayHomePath(environment.home, child)

      let isDirectory = true
      if (entry.isSymbolicLink()) {
        try {
          isDirectory = statSync(child).isDirectory()
          if (isDirectory && !isWithinDirectory(realpathSync(child), realSourceRoot)) {
            problems.push({
              code: 'escaping-symlink',
              severity: 'resource-broken',
              path: childHome,
              message: 'resolves outside the source',
            })
            continue
          }
        } catch {
          isDirectory = false
        }
      }
      if (!isDirectory) continue

      visitSkillDirectory(child, depth + 1)
    }
  }

  // Flat files live at the source root only; nested skills live in a directory.
  for (const entry of take(listing.entries)) {
    if (isFinderJunk(entry.name)) continue
    const path = join(sourceRoot, entry.name)
    const pathHome = displayHomePath(environment.home, path)

    if (entry.isFile() && entry.name.endsWith(FLAT)) {
      const id = entry.name.slice(0, -FLAT.length)
      const manifest = readManifestAt(path, id, environment, rules, entry.name)
      if (manifest.problem !== undefined) problems.push(manifest.problem)
      resources.push(skillResource(environment, source, id, manifest.name, pathHome, [pathHome], manifest.description))
      continue
    }

    if (entry.isDirectory()) visitSkillDirectory(path, 1)
  }

  if (budget.truncated) problems.push(truncation(source, environment.caps.maxEntries))

  return { sourceId: source.id, status: 'read', resources, problems }
}

export const readSkillSource = (
  source: SourceDescriptor,
  environment: CodecEnvironment,
  rules: SkillRules,
): SourceReadResult => {
  if (source.kind !== 'skill') throw new Error(`a skill reader was given a ${source.kind} source`)

  switch (source.layout) {
    case 'skill-dir':
      return readSkillDirectorySource(source, environment, rules)
    case 'flat-or-nested':
      return readFlatOrNestedSkillSource(source, environment, rules)
    default:
      // The descriptor is data, not disk: a layout this reader cannot implement
      // is a programming error, never a silent empty source.
      throw new Error(`no skill reader for layout: ${String(source.layout)}`)
  }
}
