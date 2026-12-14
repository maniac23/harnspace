import { lstatSync, readdirSync, readlinkSync, realpathSync, statSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'

import { parse as parseYaml } from 'yaml'

import type { SourceDescriptor, SourceReadResult } from '../../shared/adapters/types'
import type { HomePath, ParsedResource, Problem, ProblemCode, ResourceFile } from '../../shared/scan'
import { compareBytes, isFinderJunk, isWriteArtefact } from '../fs/naming'
import { errorCode, messageOf } from '../fs/errors'
import { displayHomePath, displayPath, displayRealPath, resolveHomePath } from './home-path'
import { truncatedListing } from './problems'
import { readTextFile, type TextRead } from './read-text'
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

export const SKILL_MANIFEST = 'SKILL.md'
const FLAT = '.md'
export const MAX_SKILL_NESTING = 6
const MAX_COPILOT_NAME_LENGTH = 64

/** What each agent requires of a manifest and a directory name (`adapters.md`). */
export interface SkillRules {
  readonly isNameRequired: boolean
  readonly isDescriptionRequired: boolean
  /** Cursor and Copilot require frontmatter `name` to equal the folder. */
  readonly isNameMatchedToDirectory: boolean
  /** Copilot additionally requires lowercase and at most 64 characters. */
  readonly isNameLowercaseAndShort: boolean
}

interface SkillContext {
  readonly source: SourceDescriptor
  readonly environment: CodecEnvironment
  readonly rules: SkillRules
}

const isWithinDirectory = (candidate: string, root: string): boolean =>
  candidate === root || candidate.startsWith(`${root}${sep}`)

/**
 * Where a link points: its own text resolved against the folder holding it.
 * That keeps a card's arrow in the same lexical world as the path beside it
 * (a temp home reached through `/private/var` stays `~/…`), and it is also
 * what lets a dead link say where it was meant to go (`discovery.md`).
 */
const linkTargetFromText = (path: string): string => {
  try {
    return resolve(dirname(path), readlinkSync(path))
  } catch {
    return path
  }
}

/**
 * One stat and, for a directory, the path it really sits at. Callers decide
 * what a failure means; a broken link and a vanished entry differ (`adapters.md`).
 */
interface TargetFacts {
  readonly isFile: boolean
  readonly isDirectory: boolean
  readonly realPath: string
}

const targetFacts = (path: string): TargetFacts => {
  const stat = statSync(path)
  return {
    isFile: stat.isFile(),
    isDirectory: stat.isDirectory(),
    realPath: stat.isDirectory() ? realpathSync(path) : path,
  }
}

type ListingRead =
  | { readonly kind: 'entries'; readonly entries: readonly Dirent[] }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unreadable'; readonly message: string }

const readListing = (root: string, environment: CodecEnvironment): ListingRead =>
  environment.cache.read(`skill-list:${root}`, () => {
    try {
      return {
        kind: 'entries',
        entries: readdirSync(root, { withFileTypes: true }).sort((left, right) => compareBytes(left.name, right.name)),
      }
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return { kind: 'absent' }
      return { kind: 'unreadable', message: messageOf(error) }
    }
  })

interface WalkResult {
  readonly files: readonly ResourceFile[]
  readonly problems: readonly Problem[]
}

/**
 * Every file under one skill, as display paths. Inner links are followed only
 * when they stay inside the directory the skill really sits in, so a skill read
 * through a link and the same skill read directly agree. A link that resolves
 * nowhere — missing target or loop — is `unresolvable-symlink`, not a hang. The
 * walk is memoised per scan: four agents over one directory share it.
 */
const walkFiles = (
  directory: string,
  directoryHome: HomePath,
  skillRoot: string,
  environment: CodecEnvironment,
): WalkResult =>
  environment.cache.read(`walk:${skillRoot}:${directory}`, () => {
    const files: ResourceFile[] = []
    const problems: Problem[] = []
    const visited = new Set<string>()
    const visiting = new Set<string>()

    const walk = (absolute: string, display: HomePath): boolean => {
      let signature: string
      try {
        signature = realpathSync(absolute)
      } catch {
        return true
      }
      if (visiting.has(signature)) {
        problems.push({
          code: 'unresolvable-symlink',
          severity: 'resource-broken',
          path: display,
          message: 'the link loops back into a directory the walk is inside',
        })
        return true
      }
      if (visited.has(signature)) return true
      visited.add(signature)
      visiting.add(signature)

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
        visiting.delete(signature)
        return true
      }

      for (const name of entries) {
        if (isFinderJunk(name) || isWriteArtefact(name)) continue
        if (files.length >= environment.caps.maxFiles) {
          problems.push({
            code: 'too-large',
            severity: 'resource-broken',
            path: display,
            message: `more than ${environment.caps.maxFiles} files`,
          })
          visiting.delete(signature)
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
              code: 'unresolvable-symlink',
              severity: 'resource-broken',
              path: childDisplay,
              message: messageOf(error),
            })
            continue
          }
          if (!isWithinDirectory(target, skillRoot)) {
            problems.push({
              code: 'escaping-symlink',
              severity: 'resource-broken',
              path: childDisplay,
              message: `resolves outside the skill: ${target}`,
            })
            continue
          }
          try {
            stat = statSync(child)
          } catch (error) {
            problems.push({
              code: 'unresolvable-symlink',
              severity: 'resource-broken',
              path: childDisplay,
              message: messageOf(error),
            })
            continue
          }
        }

        if (stat.isDirectory()) {
          if (!walk(child, childDisplay)) {
            visiting.delete(signature)
            return false
          }
          continue
        }

        files.push({ path: childDisplay, size: stat.size })
      }

      visiting.delete(signature)
      return true
    }

    walk(directory, directoryHome)
    return { files, problems }
  })

/** One manifest fact a scan or a write cannot use. */
export interface ManifestProblem {
  readonly code: ProblemCode
  readonly message: string
  /** Set for `missing-required-field`, so the write path can name the rule. */
  readonly field?: 'name' | 'description'
}

export interface ManifestInspection {
  readonly name: string
  readonly description?: string
  readonly problem?: ManifestProblem
  /** Top-level keys as the file spells them; `undefined` when it did not parse. */
  readonly frontmatter?: Readonly<Record<string, string>>
}

interface ManifestRead extends Omit<ManifestInspection, 'problem'> {
  readonly problem?: Problem
}

type FrontmatterRead =
  { readonly isOk: true; readonly data: Record<string, unknown> } | { readonly isOk: false; readonly message: string }

const FRONTMATTER = /^---\r?\n(?:([\s\S]*?)\r?\n)?---(?:\r?\n|$)/

const readFrontmatter = (text: string): FrontmatterRead => {
  const match = FRONTMATTER.exec(text)
  if (match === null) return { isOk: false, message: 'the file has no YAML frontmatter' }

  const body = match[1] ?? ''
  let parsed: unknown
  try {
    parsed = parseYaml(body)
  } catch (error) {
    return { isOk: false, message: messageOf(error) }
  }

  if (parsed === null) return { isOk: true, data: {} }
  if (typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { isOk: false, message: 'frontmatter is not a mapping' }
  }

  return { isOk: true, data: parsed as Record<string, unknown> }
}

const fieldProblem = (field: 'name' | 'description', label: string): ManifestProblem => ({
  code: 'missing-required-field',
  message: `${label} has no ${field}`,
  field,
})

/**
 * The detail pane prints keys and values verbatim, so a scalar is its own text
 * and a composite keeps its structure rather than being flattened away. This is
 * a display value, never a second parse: the frontmatter rules above already
 * decided what the codec accepts.
 */
const frontmatterOf = (data: Record<string, unknown>): Readonly<Record<string, string>> | undefined => {
  const entries = Object.entries(data)
  if (entries.length === 0) return undefined

  const display = (value: unknown): string => {
    if (typeof value === 'string') return value
    try {
      return JSON.stringify(value) ?? String(value)
    } catch {
      // A YAML alias can describe a cycle; a display value must never throw.
      return '[unreadable value]'
    }
  }

  return Object.fromEntries(entries.map(([key, value]) => [key, display(value)]))
}

/**
 * Read one manifest against one agent's rules. The scan and the write path
 * share this decision: a folder the target would not read as a skill must not
 * be copied, and a folder it would read must not be called Broken. It takes the
 * text a caller already read, so it needs no cache or scan environment.
 */
export const inspectSkillManifest = (
  textRead: TextRead,
  entryName: string,
  rules: SkillRules,
  label = SKILL_MANIFEST,
): ManifestInspection => {
  if (!textRead.isOk) {
    return { name: entryName, problem: { code: textRead.failure.code, message: textRead.failure.message } }
  }

  const frontmatter = readFrontmatter(textRead.text)
  if (!frontmatter.isOk) {
    return { name: entryName, problem: { code: 'parse-error', message: frontmatter.message } }
  }

  const { data } = frontmatter
  const displayed = frontmatterOf(data)
  const frontmatterField = displayed === undefined ? {} : { frontmatter: displayed }

  if (data.name !== undefined && typeof data.name !== 'string') {
    return {
      name: entryName,
      ...frontmatterField,
      problem: { code: 'parse-error', message: 'frontmatter name is not a string' },
    }
  }
  if (data.description !== undefined && typeof data.description !== 'string') {
    return {
      name: entryName,
      ...frontmatterField,
      problem: { code: 'parse-error', message: 'frontmatter description is not a string' },
    }
  }

  const declared = typeof data.name === 'string' ? data.name.trim() : ''
  const description = typeof data.description === 'string' ? data.description.trim() : undefined
  const name = declared !== '' ? declared : entryName

  if (rules.isNameRequired && declared === '') {
    return { name, ...frontmatterField, problem: fieldProblem('name', label) }
  }
  if (rules.isDescriptionRequired && (description === undefined || description === '')) {
    return { name, ...frontmatterField, problem: fieldProblem('description', label) }
  }
  if (rules.isNameMatchedToDirectory && declared !== '' && declared !== entryName) {
    return {
      name,
      ...frontmatterField,
      problem: {
        code: 'name-mismatch',
        message: `frontmatter name "${declared}" does not match the directory "${entryName}"`,
      },
    }
  }
  if (
    rules.isNameLowercaseAndShort &&
    declared !== '' &&
    (declared !== declared.toLowerCase() || [...declared].length > MAX_COPILOT_NAME_LENGTH)
  ) {
    return {
      name,
      ...frontmatterField,
      problem: {
        code: 'name-mismatch',
        message: 'a Copilot skill name is lowercase and at most 64 characters',
      },
    }
  }

  return description === undefined ? { name, ...frontmatterField } : { name, description, ...frontmatterField }
}

/**
 * Read one manifest as a scan Problem. Parsing failures are Broken resources;
 * the per-agent field rules are applied by `inspectSkillManifest`, so a missing
 * name on Codex and a folder mismatch on Cursor are the same shape of fact.
 */
const readManifestAt = (
  manifestPath: string,
  entryName: string,
  context: SkillContext,
  label = SKILL_MANIFEST,
): ManifestRead => {
  const { environment, rules } = context
  const manifestHome = displayHomePath(environment.home, manifestPath)
  const textRead = environment.cache.read(`text:${manifestPath}`, () =>
    readTextFile(manifestPath, environment.caps.maxFileBytes),
  )
  const inspection = inspectSkillManifest(textRead, entryName, rules, label)
  if (inspection.problem === undefined) {
    return {
      name: inspection.name,
      ...(inspection.description === undefined ? {} : { description: inspection.description }),
      ...(inspection.frontmatter === undefined ? {} : { frontmatter: inspection.frontmatter }),
    }
  }

  const { code, message } = inspection.problem
  return {
    ...inspection,
    problem: { code, message, severity: 'resource-broken', path: manifestHome },
  }
}

interface SkillFacts {
  readonly files: readonly ResourceFile[]
  readonly description?: string
  readonly frontmatter?: Readonly<Record<string, string>>
  /** Where the link points, already in its display form (`skills-ux.md`). */
  readonly linkTarget?: string
}

const skillResource = (
  context: SkillContext,
  id: string,
  name: string,
  path: HomePath,
  facts: SkillFacts,
): ParsedResource => {
  const resource: ParsedResource = {
    agentId: context.environment.agentId,
    kind: 'skill',
    sourceId: context.source.id,
    id,
    name,
    path,
    files: [...facts.files],
  }
  return {
    ...resource,
    ...(facts.description === undefined ? {} : { description: facts.description }),
    ...(facts.frontmatter === undefined ? {} : { frontmatter: facts.frontmatter }),
    ...(facts.linkTarget === undefined ? {} : { linkTarget: facts.linkTarget }),
  }
}

const listingResult = (context: SkillContext, listing: ListingRead): SourceReadResult | undefined => {
  if (listing.kind === 'absent') {
    return { sourceId: context.source.id, status: 'absent', resources: [], problems: [] }
  }
  if (listing.kind === 'unreadable') {
    return {
      sourceId: context.source.id,
      status: 'unreadable',
      resources: [],
      problems: [
        {
          code: 'source-unreadable',
          severity: 'kind-unavailable',
          path: context.source.path,
          message: listing.message,
        },
      ],
    }
  }
  return undefined
}

const readSkillDirectorySource = (context: SkillContext): SourceReadResult => {
  const { environment, source } = context
  const sourceRoot = resolveHomePath(environment.home, source.path)
  const listing = readListing(sourceRoot, environment)
  const early = listingResult(context, listing)
  if (early !== undefined) return early
  if (listing.kind !== 'entries') throw new Error('a listing result must carry entries')

  let entries = [...listing.entries]

  const problems: Problem[] = []
  if (entries.length > environment.caps.maxEntries) {
    entries = entries.slice(0, environment.caps.maxEntries)
    problems.push(truncatedListing(source.path, environment.caps.maxEntries))
  }

  const resources: ParsedResource[] = []
  for (const entry of entries) {
    if (isFinderJunk(entry.name) || isWriteArtefact(entry.name)) continue

    const directory = join(sourceRoot, entry.name)
    const directoryHome = displayHomePath(environment.home, directory)
    let linkTarget: string | undefined
    let isDirectory = entry.isDirectory()
    let realDirectory = directory
    if (entry.isSymbolicLink()) {
      linkTarget = displayPath(environment.home, linkTargetFromText(directory))
      try {
        const target = targetFacts(directory)
        isDirectory = target.isDirectory
        realDirectory = target.realPath
      } catch (error) {
        // A linked entry that resolves nowhere is a row of its own, so the dead
        // link can be found and removed (`discovery.md`).
        problems.push({
          code: 'unresolvable-symlink',
          severity: 'resource-broken',
          path: directoryHome,
          message: messageOf(error),
        })
        resources.push(skillResource(context, entry.name, entry.name, directoryHome, { files: [], linkTarget }))
        continue
      }
    } else if (isDirectory) {
      try {
        realDirectory = targetFacts(directory).realPath
      } catch {
        // The listing saw it; the manifest read below reports a vanished entry.
      }
    }
    if (!isDirectory) continue

    const manifest = readManifestAt(join(directory, SKILL_MANIFEST), entry.name, context)
    const walk = walkFiles(directory, directoryHome, realDirectory, environment)
    problems.push(...walk.problems)
    if (manifest.problem !== undefined) problems.push(manifest.problem)

    resources.push(
      skillResource(context, entry.name, manifest.name, directoryHome, {
        files: walk.files,
        description: manifest.description,
        frontmatter: manifest.frontmatter,
        linkTarget,
      }),
    )
  }

  return { sourceId: source.id, status: 'read', resources, problems }
}

interface Budget {
  entries: number
  isTruncated: boolean
}

/**
 * OpenCode reads a flat `<id>.md` at the source root or a `<dir>/SKILL.md`
 * nested up to six levels. A directory without `SKILL.md` is an organisational
 * folder, not a Broken skill, so this reader never reports `missing-manifest`.
 */
const readFlatOrNestedSkillSource = (context: SkillContext): SourceReadResult => {
  const { environment, source } = context
  const sourceRoot = resolveHomePath(environment.home, source.path)
  const listing = readListing(sourceRoot, environment)
  const early = listingResult(context, listing)
  if (early !== undefined) return early
  if (listing.kind !== 'entries') throw new Error('a listing result must carry entries')

  const resources: ParsedResource[] = []
  const problems: Problem[] = []
  const budget: Budget = { entries: 0, isTruncated: false }
  const visitingDirectories = new Set<string>()
  let realSourceRoot = sourceRoot
  try {
    realSourceRoot = realpathSync(sourceRoot)
  } catch {
    // The listing above proved the source is reachable.
  }
  visitingDirectories.add(realSourceRoot)

  const take = <T>(items: T[]): T[] => {
    const remaining = environment.caps.maxEntries - budget.entries
    if (items.length > remaining) {
      budget.isTruncated = true
      items = items.slice(0, Math.max(remaining, 0))
    }
    budget.entries += items.length
    return items
  }

  const visitSkillDirectory = (
    directory: string,
    depth: number,
    realDirectory: string,
    isThroughLink: boolean,
  ): void => {
    const directoryHome = displayHomePath(environment.home, directory)

    if (visitingDirectories.has(realDirectory)) {
      problems.push({
        code: 'unresolvable-symlink',
        severity: 'resource-broken',
        path: directoryHome,
        message: 'the link loops back into a folder the walk is inside',
      })
      return
    }
    visitingDirectories.add(realDirectory)

    let manifestStat
    try {
      manifestStat = statSync(join(directory, SKILL_MANIFEST))
    } catch {
      manifestStat = undefined
    }

    if (manifestStat?.isFile() === true) {
      const entryName = basename(directory)
      const manifest = readManifestAt(join(directory, SKILL_MANIFEST), entryName, context)
      const walk = walkFiles(directory, directoryHome, realDirectory, environment)
      problems.push(...walk.problems)
      if (manifest.problem !== undefined) problems.push(manifest.problem)
      resources.push(
        skillResource(context, entryName, manifest.name, directoryHome, {
          files: walk.files,
          description: manifest.description,
          frontmatter: manifest.frontmatter,
          linkTarget: isThroughLink ? displayRealPath(environment.home, realDirectory) : undefined,
        }),
      )
      visitingDirectories.delete(realDirectory)
      return
    }

    if (depth >= MAX_SKILL_NESTING) {
      visitingDirectories.delete(realDirectory)
      return
    }

    const listing = readListing(directory, environment)
    if (listing.kind !== 'entries') {
      problems.push({
        code: 'unclassified',
        severity: 'resource-broken',
        path: directoryHome,
        message: listing.kind === 'unreadable' ? listing.message : 'the directory vanished',
      })
      visitingDirectories.delete(realDirectory)
      return
    }

    for (const entry of take([...listing.entries])) {
      if (isFinderJunk(entry.name) || isWriteArtefact(entry.name)) continue

      const child = join(directory, entry.name)
      const childHome = displayHomePath(environment.home, child)

      let isDirectory = entry.isDirectory()
      let childReal = child
      if (entry.isSymbolicLink()) {
        try {
          const target = targetFacts(child)
          isDirectory = target.isDirectory
          childReal = target.realPath
        } catch (error) {
          problems.push({
            code: 'unresolvable-symlink',
            severity: 'resource-broken',
            path: childHome,
            message: messageOf(error),
          })
          continue
        }
      } else if (isDirectory) {
        try {
          childReal = targetFacts(child).realPath
        } catch {
          continue
        }
      }
      if (!isDirectory) continue

      visitSkillDirectory(child, depth + 1, childReal, isThroughLink || entry.isSymbolicLink())
    }

    visitingDirectories.delete(realDirectory)
  }

  // Flat files live at the source root only; nested skills live in a directory.
  // A link at the root is resolved once, so a linked folder and a linked `.md`
  // file are read wherever they point (`discovery.md`).
  for (const entry of take([...listing.entries])) {
    if (isFinderJunk(entry.name) || isWriteArtefact(entry.name)) continue
    const path = join(sourceRoot, entry.name)
    const pathHome = displayHomePath(environment.home, path)

    let isFile = entry.isFile()
    let isDirectory = entry.isDirectory()
    let linkTarget: string | undefined
    let realPath = path
    if (entry.isSymbolicLink()) linkTarget = displayPath(environment.home, linkTargetFromText(path))
    if (entry.isSymbolicLink() || isDirectory) {
      try {
        const target = targetFacts(path)
        isFile = target.isFile
        isDirectory = target.isDirectory
        realPath = target.realPath
      } catch (error) {
        if (!entry.isSymbolicLink()) continue
        problems.push({
          code: 'unresolvable-symlink',
          severity: 'resource-broken',
          path: pathHome,
          message: messageOf(error),
        })
        const id = entry.name.endsWith(FLAT) ? entry.name.slice(0, -FLAT.length) : entry.name
        resources.push(skillResource(context, id, id, pathHome, { files: [], linkTarget }))
        continue
      }
    }

    if (isDirectory && visitingDirectories.has(realPath)) {
      problems.push({
        code: 'unresolvable-symlink',
        severity: 'resource-broken',
        path: pathHome,
        message: 'the link loops back into a folder the walk is inside',
      })
      const id = entry.name.endsWith(FLAT) ? entry.name.slice(0, -FLAT.length) : entry.name
      resources.push(skillResource(context, id, id, pathHome, { files: [], linkTarget }))
      continue
    }

    if (isFile && entry.name.endsWith(FLAT)) {
      const id = entry.name.slice(0, -FLAT.length)
      const manifest = readManifestAt(path, id, context, entry.name)
      if (manifest.problem !== undefined) problems.push(manifest.problem)
      let size = 0
      try {
        size = statSync(path).size
      } catch {
        // The listing saw it; a vanished file contributes a zero-size entry.
      }
      resources.push(
        skillResource(context, id, manifest.name, pathHome, {
          files: [{ path: pathHome, size }],
          description: manifest.description,
          frontmatter: manifest.frontmatter,
          linkTarget,
        }),
      )
      continue
    }

    if (isDirectory) visitSkillDirectory(path, 1, realPath, entry.isSymbolicLink())
  }

  if (budget.isTruncated) problems.push(truncatedListing(source.path, environment.caps.maxEntries))
  visitingDirectories.delete(realSourceRoot)

  return { sourceId: source.id, status: 'read', resources, problems }
}

export const readSkillSource = (
  source: SourceDescriptor,
  environment: CodecEnvironment,
  rules: SkillRules,
): SourceReadResult => {
  if (source.kind !== 'skill') throw new Error(`a skill reader was given a ${source.kind} source`)

  const context: SkillContext = { source, environment, rules }

  switch (source.layout) {
    case 'skill-dir':
      return readSkillDirectorySource(context)
    case 'flat-or-nested':
      return readFlatOrNestedSkillSource(context)
    default:
      // The descriptor is data, not disk: a layout this reader cannot implement
      // is a programming error, never a silent empty source.
      throw new Error(`no skill reader for layout: ${String(source.layout)}`)
  }
}
