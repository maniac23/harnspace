import type { AgentId } from '../../shared/agents'
import type { ScanProgress } from '../../shared/ipc/events'
import type { Installation, ParsedResource, Problem, ScanResult } from '../../shared/scan'
import { normaliseResourceName, RESOURCE_KINDS } from '../../shared/scan'
import { resolveHomePath } from '../adapters/home-path'
import { compareBytes } from '../fs/naming'
import type { HomeRoot } from '../paths'
import type { Caps } from './caps'
import { collectSources, type SourceCollection, type SourceRead } from './collect'
import { treeHash } from './tree-hash'

/**
 * `discovery.md`'s one full pass: a pure function of the injected home root,
 * the selection and the managed baseline. It reads the filesystem and returns
 * a result; it writes nothing and knows nothing about SQLite or IPC.
 *
 * The pass has two halves. `collect.ts` reads sources and is resumable, so a
 * cancel can be observed between sources; this module turns what it read into
 * the result, and assembling is pure and synchronous. `scan` drains the read
 * half in one go for the launch; `scanCancellable` awaits between sources so
 * main stays free to receive `scan:cancel`. A cancelled scan returns `null`:
 * a half-filled inventory that looked complete would be worse than none.
 */

export interface ManagedBaseline {
  readonly agentId: AgentId
  /** Home-relative without `~/`, as the durable record stores it. */
  readonly path: string
  readonly treeHash: string
  /** The managed record's own facts; absent on a baseline built only to match. */
  readonly installedAt?: string
  readonly origin?: string
}

export interface ScanOptions {
  readonly home: HomeRoot
  readonly selection: readonly AgentId[]
  readonly baseline: readonly ManagedBaseline[]
  readonly generation: number
  readonly now?: () => Date
  /** The starting values are `discovery.md`'s; a test injects a smaller set. */
  readonly caps?: Caps
  /** Per-source facts for the scan log; the pass itself stays filesystem-only. */
  readonly onSourceRead?: (read: SourceRead) => void
}

export interface CancellableScanOptions extends ScanOptions {
  readonly isCancelled: () => boolean
  readonly onProgress: (progress: ScanProgress) => void
  /** The await between checkpoints; a test injects one it can hold open. */
  readonly turn?: () => Promise<void>
}

/** Attribution is a post-pass, after every read has finished. */
interface AssemblyOptions {
  readonly home: HomeRoot
  readonly baseline: readonly ManagedBaseline[]
  readonly generation: number
  readonly now?: () => Date
}

const groupKey = (installation: Installation): string =>
  `${installation.agentId}\0${installation.kind}\0${normaliseResourceName(installation.name)}`

/**
 * A resource-broken problem concerns a resource either by its path or, where
 * one file holds many resources, by the entry key inside it. The `entry` branch
 * is what lets one row be Broken while its siblings stay readable.
 */
const firstBrokenProblem = (resource: ParsedResource, problems: readonly Problem[]): Problem | undefined =>
  problems.find((problem) => {
    if (problem.severity !== 'resource-broken') return false
    if (problem.entry !== undefined) return problem.path === resource.path && problem.entry === resource.id
    return problem.path === resource.path || problem.path.startsWith(`${resource.path}/`)
  })

/**
 * Status precedence is Broken > Drifted > Managed > Detected. The baseline
 * matches on (agent, resolved path) and ignores the source, so a descriptor
 * change cannot orphan a record. A matched record also contributes the origin
 * and installation date the detail pane prints; only Managed and Drifted rows
 * carry them, because a Broken row has already lost the managed relationship.
 */
interface StatusResult {
  readonly status: Installation['status']
  readonly managed?: NonNullable<Installation['managed']>
}

const statusOf = (options: {
  readonly installation: Installation
  readonly problem: Problem | undefined
  readonly baseline: ReadonlyMap<string, ManagedBaseline>
  readonly hashes: Map<string, string | null>
}): StatusResult => {
  if (options.problem !== undefined) return { status: 'broken' }

  const key = `${options.installation.agentId}\0${options.installation.resolvedPath}`
  const stored = options.baseline.get(key)
  if (stored === undefined) return { status: 'detected' }

  let hash = options.hashes.get(options.installation.resolvedPath)
  if (hash === undefined) {
    hash = treeHash(options.installation.resolvedPath)
    options.hashes.set(options.installation.resolvedPath, hash)
  }

  const managed =
    stored.installedAt === undefined || stored.origin === undefined
      ? undefined
      : { installedAt: stored.installedAt, origin: stored.origin }

  return {
    status: hash === stored.treeHash ? 'managed' : 'drifted',
    ...(managed === undefined ? {} : { managed }),
  }
}

/** Everything after the reads: identity, status, shadowing, ordering, counters. */
const assemble = (collected: SourceCollection, options: AssemblyOptions): ScanResult => {
  const now = options.now ?? (() => new Date())

  // The key carries the name because one MCP or plugin-list file holds many
  // resources; the later source wins, exactly as its Installation does.
  const resourcesByKey = new Map<string, ParsedResource>()
  for (const read of collected.reads) {
    for (const resource of read.result.resources) {
      const resolvedPath = resolveHomePath(options.home, resource.path)
      const key = `${resolvedPath}\0${resource.kind}\0${normaliseResourceName(resource.name)}`
      resourcesByKey.set(key, resource)
    }
  }

  const baseline = new Map<string, ManagedBaseline>()
  for (const entry of options.baseline) {
    baseline.set(`${entry.agentId}\0${options.home.resolve(entry.path)}`, entry)
  }
  const hashes = new Map<string, string | null>()

  const installations: Installation[] = []
  for (const read of collected.reads) {
    for (const resource of read.result.resources) {
      const resolvedPath = resolveHomePath(options.home, resource.path)
      const problem = firstBrokenProblem(resource, read.result.problems)
      const installation: Installation = {
        agentId: read.agentId,
        sourceId: read.source.id,
        role: read.source.role,
        kind: resource.kind,
        name: resource.name,
        resourcePath: resource.path,
        resolvedPath,
        ...(resource.linkTarget === undefined ? {} : { linkTarget: resource.linkTarget }),
        status: 'detected',
      }

      const status = statusOf({ installation, problem, baseline, hashes })
      installations.push({
        ...installation,
        ...status,
        ...(problem === undefined ? {} : { problem }),
      })
    }
  }

  // Precedence within (agent, kind) by source order: the later source wins and
  // every earlier copy is shadowed. Reads follow descriptor order, so the last
  // row in a group is the winner.
  const groups = new Map<string, Installation[]>()
  for (const installation of installations) {
    const key = groupKey(installation)
    const group = groups.get(key)
    if (group === undefined) groups.set(key, [installation])
    else group.push(installation)
  }

  let shadowed = 0
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const winner = group[group.length - 1]
    if (winner === undefined) continue
    for (const installation of group.slice(0, -1)) {
      installation.shadowedBy = winner.sourceId
      shadowed += 1
    }
  }

  installations.sort(
    (left, right) =>
      compareBytes(left.agentId, right.agentId) ||
      compareBytes(left.kind, right.kind) ||
      compareBytes(normaliseResourceName(left.name), normaliseResourceName(right.name)) ||
      compareBytes(left.resolvedPath, right.resolvedPath),
  )

  for (const observation of collected.observations) {
    for (const kind of RESOURCE_KINDS) {
      observation.counts[kind] = installations.filter(
        (installation) =>
          installation.agentId === observation.agentId &&
          installation.kind === kind &&
          installation.shadowedBy === undefined,
      ).length
    }
  }

  collected.problems.sort(
    (left, right) =>
      compareBytes(left.path, right.path) ||
      compareBytes(left.code, right.code) ||
      compareBytes(left.message, right.message),
  )

  /**
   * A content-equality hint is only meaningful where one name has more than one
   * copy on disk. Hash those resources — the handful the detail compares — and
   * leave every other resource without a hash, so this never becomes a pass
   * over the whole tree (`discovery.md`).
   */
  const contentHashes = new Map<string, string>()
  const copies = new Map<string, Set<string>>()
  for (const installation of installations) {
    if (installation.kind !== 'skill') continue
    const key = normaliseResourceName(installation.name)
    const paths = copies.get(key) ?? new Set<string>()
    paths.add(installation.resolvedPath)
    copies.set(key, paths)
  }
  for (const paths of copies.values()) {
    if (paths.size < 2) continue
    for (const path of paths) {
      let hash = hashes.get(path)
      if (hash === undefined) {
        hash = treeHash(path)
        hashes.set(path, hash)
      }
      if (hash !== null) contentHashes.set(path, hash)
    }
  }

  const resources = [...resourcesByKey.values()]
    .map((resource) => {
      if (resource.kind !== 'skill') return resource

      const resolvedPath = resolveHomePath(options.home, resource.path)
      const hash = contentHashes.get(resolvedPath)
      return hash === undefined ? resource : { ...resource, treeHash: hash }
    })
    .sort(
      (left, right) =>
        compareBytes(left.path, right.path) ||
        compareBytes(left.kind, right.kind) ||
        compareBytes(normaliseResourceName(left.name), normaliseResourceName(right.name)),
    )

  return {
    generation: options.generation,
    startedAt: collected.startedAt,
    completedAt: now().toISOString(),
    agents: collected.observations,
    resources,
    installations,
    problems: collected.problems,
    counters: {
      filesRead: collected.filesRead,
      sourcesRead: collected.sourcesRead,
      sourcesAbsent: collected.sourcesAbsent,
      sourcesUnreadable: collected.sourcesUnreadable,
      installationsProduced: installations.length,
      shadowed,
    },
  }
}

const drain = (steps: Generator<ScanProgress, SourceCollection, void>): SourceCollection => {
  for (;;) {
    const step = steps.next()
    if (step.done) return step.value
  }
}

export const scan = (options: ScanOptions): ScanResult => {
  const collected = drain(collectSources(options))
  return assemble(collected, options)
}

const defaultTurn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

/**
 * The same pass, one source at a time, yielding to the event loop at every
 * checkpoint. `null` is a cancelled scan and is never imported: the caller
 * discards it and pushes nothing.
 */
export const scanCancellable = async (options: CancellableScanOptions): Promise<ScanResult | null> => {
  const turn = options.turn ?? defaultTurn
  const steps = collectSources(options)

  for (;;) {
    await turn()
    if (options.isCancelled()) return null

    const step = steps.next()
    if (step.done) return assemble(step.value, options)
    options.onProgress(step.value)
  }
}
