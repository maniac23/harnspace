import { existsSync } from 'node:fs'

import type { AgentId } from '../../shared/agents'
import type { SourceDescriptor, SourceReadResult } from '../../shared/adapters/types'
import type {
  AgentObservation,
  Installation,
  KindState,
  ParsedResource,
  Problem,
  ResourceKind,
  ScanResult,
} from '../../shared/scan'
import { RESOURCE_KINDS } from '../../shared/scan'
import { adapters } from '../adapters/registry'
import { resolveHomePath } from '../adapters/home-path'
import { compareBytes } from '../fs/naming'
import type { HomeRoot } from '../paths'
import { treeHash } from './tree-hash'

/**
 * `discovery.md`'s one full pass: a pure function of the injected home root,
 * the selection and the managed baseline. It reads the filesystem and returns
 * a result; it writes nothing and knows nothing about SQLite or IPC.
 */

export interface ManagedBaseline {
  readonly agentId: AgentId
  /** Home-relative without `~/`, as the durable record stores it. */
  readonly path: string
  readonly treeHash: string
}

export interface ScanOptions {
  readonly home: HomeRoot
  readonly selection: readonly AgentId[]
  readonly baseline: readonly ManagedBaseline[]
  readonly generation: number
  readonly now?: () => Date
}

interface SourceRead {
  readonly agentId: AgentId
  readonly source: SourceDescriptor
  readonly result: SourceReadResult
}

const kindStates = (state: KindState): Record<ResourceKind, KindState> => ({
  skill: state,
  plugin: state,
  mcp: state,
})

/** A later clean source may add rows, but never erases an earlier problem. */
const KIND_RANK: Record<KindState, number> = {
  unavailable: 0,
  empty: 1,
  ok: 2,
  partial: 3,
  unreadable: 4,
}

const mergeKindState = (kinds: Record<ResourceKind, KindState>, kind: ResourceKind, state: KindState): void => {
  if (KIND_RANK[state] > KIND_RANK[kinds[kind]]) kinds[kind] = state
}

const zeroCounts = (): Record<ResourceKind, number> => ({ skill: 0, plugin: 0, mcp: 0 })

const normaliseName = (name: string): string => name.normalize('NFC').trim().toLowerCase()

const groupKey = (installation: Installation): string =>
  `${installation.agentId}\0${installation.kind}\0${normaliseName(installation.name)}`

const firstBrokenProblem = (resource: ParsedResource, problems: readonly Problem[]): Problem | undefined =>
  problems.filter(
    (problem) =>
      problem.severity === 'resource-broken' &&
      (problem.path === resource.path || problem.path.startsWith(`${resource.path}/`)),
  )[0]

/**
 * Status precedence is Broken > Drifted > Managed > Detected. The baseline
 * matches on (agent, resolved path) and ignores the source, so a descriptor
 * change cannot orphan a record.
 */
const statusOf = (options: {
  readonly installation: Installation
  readonly problem: Problem | undefined
  readonly baseline: ReadonlyMap<string, ManagedBaseline>
  readonly hashes: Map<string, string | null>
}): Installation['status'] => {
  if (options.problem !== undefined) return 'broken'

  const key = `${options.installation.agentId}\0${options.installation.resolvedPath}`
  const stored = options.baseline.get(key)
  if (stored === undefined) return 'detected'

  let hash = options.hashes.get(options.installation.resolvedPath)
  if (hash === undefined) {
    hash = treeHash(options.installation.resolvedPath)
    options.hashes.set(options.installation.resolvedPath, hash)
  }

  return hash === stored.treeHash ? 'managed' : 'drifted'
}

export const scan = (options: ScanOptions): ScanResult => {
  const now = options.now ?? (() => new Date())
  const startedAt = now().toISOString()
  const selected = new Set(options.selection)

  const reads: SourceRead[] = []
  const problems: Problem[] = []
  let filesRead = 0
  let sourcesRead = 0
  let sourcesAbsent = 0
  let sourcesUnreadable = 0

  const observations: AgentObservation[] = []

  for (const adapter of adapters) {
    if (!selected.has(adapter.descriptor.agentId)) continue

    const isAvailable = adapter.descriptor.rootPath.some((path) => existsSync(resolveHomePath(options.home, path)))
    const kinds = kindStates(isAvailable ? 'empty' : 'unavailable')

    if (isAvailable) {
      for (const source of adapter.descriptor.sources) {
        const result = adapter.hooks.readSource(source, {
          agentId: adapter.descriptor.agentId,
          home: options.home,
        })

        switch (result.status) {
          case 'absent':
            sourcesAbsent += 1
            break
          case 'unreadable':
            sourcesUnreadable += 1
            problems.push(...result.problems)
            mergeKindState(kinds, source.kind, 'unreadable')
            break
          case 'read':
            sourcesRead += 1
            problems.push(...result.problems)
            filesRead += result.resources.reduce((total, resource) => total + (resource.files?.length ?? 0), 0)
            if (result.problems.some((problem) => problem.severity === 'kind-partial')) {
              mergeKindState(kinds, source.kind, 'partial')
            } else if (result.resources.length > 0) {
              mergeKindState(kinds, source.kind, 'ok')
            }
            reads.push({ agentId: adapter.descriptor.agentId, source, result })
            break
        }
      }
    }

    observations.push({
      agentId: adapter.descriptor.agentId,
      available: isAvailable,
      kinds,
      counts: zeroCounts(),
    })
  }

  // Attribution is a post-pass, after every read has finished: read-completion
  // order never decides precedence. One resolved path is one parsed resource.
  const resourcesByPath = new Map<string, ParsedResource>()
  for (const read of reads) {
    for (const resource of read.result.resources) {
      const resolvedPath = resolveHomePath(options.home, resource.path)
      if (!resourcesByPath.has(resolvedPath)) resourcesByPath.set(resolvedPath, resource)
    }
  }

  const baseline = new Map<string, ManagedBaseline>()
  for (const entry of options.baseline) {
    baseline.set(`${entry.agentId}\0${options.home.resolve(entry.path)}`, entry)
  }
  const hashes = new Map<string, string | null>()

  const installations: Installation[] = []
  for (const read of reads) {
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
        status: 'detected',
      }

      installations.push({
        ...installation,
        status: statusOf({ installation, problem, baseline, hashes }),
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
      compareBytes(normaliseName(left.name), normaliseName(right.name)) ||
      compareBytes(left.resolvedPath, right.resolvedPath),
  )

  for (const observation of observations) {
    for (const kind of RESOURCE_KINDS) {
      observation.counts[kind] = installations.filter(
        (installation) =>
          installation.agentId === observation.agentId &&
          installation.kind === kind &&
          installation.shadowedBy === undefined,
      ).length
    }
  }

  problems.sort(
    (left, right) =>
      compareBytes(left.path, right.path) ||
      compareBytes(left.code, right.code) ||
      compareBytes(left.message, right.message),
  )

  const resources = [...resourcesByPath.entries()]
    .sort(([left], [right]) => compareBytes(left, right))
    .map(([, resource]) => resource)

  return {
    generation: options.generation,
    startedAt,
    completedAt: now().toISOString(),
    agents: observations,
    resources,
    installations,
    problems,
    counters: {
      filesRead,
      sourcesRead,
      sourcesAbsent,
      sourcesUnreadable,
      installationsProduced: installations.length,
      shadowed,
    },
  }
}
