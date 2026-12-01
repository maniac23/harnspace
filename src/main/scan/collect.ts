import type { SourceDescriptor, SourceReadResult } from '../../shared/adapters/types'
import type { AgentId } from '../../shared/agents'
import type { ScanProgress } from '../../shared/ipc/events'
import type { AgentObservation, KindState, Problem, ResourceKind } from '../../shared/scan'
import { isAgentAvailable } from '../adapters/availability'
import { createReadCache } from '../adapters/read-cache'
import { adapters } from '../adapters/registry'
import type { HomeRoot } from '../paths'
import { DEFAULT_CAPS, type Caps } from './caps'

/**
 * The read half of `discovery.md`'s one pass: availability, then every source
 * of every selected agent, read once per (resolved path, slice). It is a
 * generator so the two drivers can share one loop: `scan` drains it
 * synchronously, and `scanCancellable` awaits between sources, which is what
 * lets a cancel request reach main while a scan runs. Each `yield` is the
 * progress event `discovery.md` defines — per (agent, source), never per file.
 */

interface AgentPlan {
  readonly agentId: AgentId
  readonly adapter: (typeof adapters)[number]
  readonly isAvailable: boolean
  readonly sources: readonly SourceDescriptor[]
  /** The observation this plan's reads fill in, built once so the two cannot drift. */
  readonly observation: AgentObservation
}

export interface SourceRead {
  readonly agentId: AgentId
  readonly source: SourceDescriptor
  readonly result: SourceReadResult
}

export interface SourceCollection {
  readonly startedAt: string
  readonly reads: SourceRead[]
  readonly observations: AgentObservation[]
  readonly problems: Problem[]
  readonly filesRead: number
  readonly sourcesRead: number
  readonly sourcesAbsent: number
  readonly sourcesUnreadable: number
}

export interface CollectOptions {
  readonly home: HomeRoot
  readonly selection: readonly AgentId[]
  readonly generation: number
  readonly now?: () => Date
  readonly caps?: Caps
  /**
   * One call per source, before its progress step. The scan service turns these
   * facts into `scan-source-error` and `scan-problem` lines without the reader
   * knowing a log exists.
   */
  readonly onSourceRead?: (read: SourceRead) => void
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

/** The problem state a successful read contributes, if any. */
const problemStateOf = (problems: readonly Problem[]): KindState | undefined =>
  problems.reduce<KindState | undefined>((worst, problem) => {
    const state: KindState | undefined =
      problem.severity === 'kind-partial'
        ? 'partial'
        : problem.severity === 'kind-unavailable'
          ? 'unreadable'
          : undefined
    if (state === undefined) return worst
    return worst === undefined || KIND_RANK[state] > KIND_RANK[worst] ? state : worst
  }, undefined)

export const collectSources = function* (options: CollectOptions): Generator<ScanProgress, SourceCollection, void> {
  const now = options.now ?? (() => new Date())
  const caps = options.caps ?? DEFAULT_CAPS
  const cache = createReadCache()
  const startedAt = now().toISOString()
  const selected = new Set(options.selection)

  // Availability is decided before any source is read, because `total` in a
  // progress event has to name the whole job rather than a growing count.
  const plans: AgentPlan[] = []
  for (const adapter of adapters) {
    if (!selected.has(adapter.descriptor.agentId)) continue

    const isAvailable = isAgentAvailable(adapter.descriptor, options.home)
    plans.push({
      agentId: adapter.descriptor.agentId,
      adapter,
      isAvailable,
      sources: isAvailable ? adapter.descriptor.sources : [],
      observation: {
        agentId: adapter.descriptor.agentId,
        available: isAvailable,
        kinds: kindStates(isAvailable ? 'empty' : 'unavailable'),
        counts: zeroCounts(),
      },
    })
  }

  const total = plans.reduce((count, plan) => count + plan.sources.length, 0)
  const observations = plans.map((plan) => plan.observation)

  const reads: SourceRead[] = []
  const problems: Problem[] = []
  const filePaths = new Set<string>()
  let bundledFilesRead = 0
  let sourcesRead = 0
  let sourcesAbsent = 0
  let sourcesUnreadable = 0
  let index = 0

  for (const plan of plans) {
    const observation = plan.observation

    for (const source of plan.sources) {
      const result = plan.adapter.hooks.readSource(source, {
        agentId: plan.agentId,
        home: options.home,
        caps,
        cache,
      })

      switch (result.status) {
        case 'absent':
          sourcesAbsent += 1
          break
        case 'unreadable':
          sourcesUnreadable += 1
          problems.push(...result.problems)
          mergeKindState(observation.kinds, source.kind, 'unreadable')
          break
        case 'read':
          sourcesRead += 1
          problems.push(...result.problems)
          for (const resource of result.resources) {
            for (const file of resource.files ?? []) filePaths.add(file.path)
          }
          bundledFilesRead += result.filesRead ?? 0
          const problemState = problemStateOf(result.problems)
          if (problemState !== undefined) mergeKindState(observation.kinds, source.kind, problemState)
          if (result.resources.length > 0) mergeKindState(observation.kinds, source.kind, 'ok')
          reads.push({ agentId: plan.agentId, source, result })
          break
      }

      options.onSourceRead?.({ agentId: plan.agentId, source, result })

      index += 1
      yield { generation: options.generation, agentId: plan.agentId, sourceId: source.id, index, total }
    }
  }

  return {
    startedAt,
    reads,
    observations,
    problems,
    filesRead: filePaths.size + bundledFilesRead,
    sourcesRead,
    sourcesAbsent,
    sourcesUnreadable,
  }
}
