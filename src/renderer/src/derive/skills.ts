import type { AdapterDescriptor } from '../../../shared/adapters/types'
import { AGENT_IDS, type AgentId } from '../../../shared/agents'
import {
  INSTALLATION_STATUSES,
  normaliseResourceName,
  type HomePath,
  type InstallationStatus,
  type KindState,
  type ScanResult,
} from '../../../shared/scan'

/**
 * The Skills list's own derivation, kept out of the store and the view so it
 * can be asserted without a DOM. Everything here is read from the one pushed
 * `AppState`: no channel is asked per row (`docs/architecture/ipc.md`).
 *
 * Row identity is the normalised name within the skill kind, and the status is
 * the worst non-shadowed Installation's — the Skill status summary
 * `docs/product/skills-ux.md` defines. A shadowed copy keeps its status but is
 * not a row.
 */

export interface SkillRow {
  /** The normalised name; the group key and the sort key. */
  readonly key: string
  /** The display spelling of the first agent in registry order. */
  readonly name: string
  readonly description?: string
  readonly status: InstallationStatus
}

export interface SkillSource {
  readonly agentId: AgentId
  readonly agentName: string
  readonly sourceId: string
  readonly path: HomePath
  readonly kindState: KindState
}

/** A source that was not read whole: the list is real, but it may be short. */
export interface SkillSourceWarning {
  readonly source: SkillSource
  readonly reason: 'unreadable' | 'partial'
}

export type SkillsSurface =
  | { readonly kind: 'no-scan' }
  | { readonly kind: 'rows'; readonly rows: readonly SkillRow[]; readonly warnings: readonly SkillSourceWarning[] }
  | {
      readonly kind: 'empty'
      readonly sources: readonly SkillSource[]
      readonly warnings: readonly SkillSourceWarning[]
    }
  | { readonly kind: 'error'; readonly sources: readonly SkillSource[] }

export const STATUS_LABELS: Readonly<Record<InstallationStatus, string>> = {
  detected: 'Detected',
  managed: 'Managed',
  drifted: 'Drifted',
  broken: 'Broken',
}

/** The tuple is ordered Broken > Drifted > Managed > Detected, so its index is the rank. */
const statusRank = (status: InstallationStatus): number => INSTALLATION_STATUSES.indexOf(status)

const agentRank = (agentId: AgentId): number => AGENT_IDS.indexOf(agentId)

const worse = (left: InstallationStatus, right: InstallationStatus): InstallationStatus =>
  statusRank(right) > statusRank(left) ? right : left

const skillSourcesOf = (scan: ScanResult, adapters: readonly AdapterDescriptor[]): SkillSource[] => {
  const sources: SkillSource[] = []

  for (const observation of scan.agents) {
    const descriptor = adapters.find((candidate) => candidate.agentId === observation.agentId)
    if (descriptor === undefined) continue

    for (const source of descriptor.sources) {
      if (source.kind !== 'skill') continue
      sources.push({
        agentId: descriptor.agentId,
        agentName: descriptor.displayName,
        sourceId: source.id,
        path: source.path,
        kindState: observation.kinds.skill,
      })
    }
  }

  return sources
}

const isWarningState = (state: KindState): state is SkillSourceWarning['reason'] =>
  state === 'unreadable' || state === 'partial'

const warningsOf = (sources: readonly SkillSource[]): SkillSourceWarning[] =>
  sources.flatMap((source) => (isWarningState(source.kindState) ? [{ source, reason: source.kindState }] : []))

export const deriveSkillRows = (scan: ScanResult | null): SkillRow[] => {
  if (scan === null) return []

  const descriptions = new Map<HomePath, string>()
  for (const resource of scan.resources) {
    if (resource.description !== undefined && resource.description !== '') {
      descriptions.set(resource.path, resource.description)
    }
  }

  interface Installation {
    readonly name: string
    readonly agentId: AgentId
    readonly resourcePath: HomePath
    readonly status: InstallationStatus
  }

  const groups = new Map<string, Installation[]>()
  for (const installation of scan.installations) {
    if (installation.kind !== 'skill' || installation.shadowedBy !== undefined) continue

    const key = normaliseResourceName(installation.name)
    const group = groups.get(key) ?? []
    group.push({
      name: installation.name,
      agentId: installation.agentId,
      resourcePath: installation.resourcePath,
      status: installation.status,
    })
    groups.set(key, group)
  }

  const rows: SkillRow[] = []
  for (const [key, group] of groups) {
    const ordered = [...group].sort((left, right) => agentRank(left.agentId) - agentRank(right.agentId))
    const winner = ordered[0]
    if (winner === undefined) continue

    const status = ordered.reduce<InstallationStatus>(
      (current, installation) => worse(current, installation.status),
      'detected',
    )
    const description = descriptions.get(winner.resourcePath)

    rows.push({
      key,
      name: winner.name,
      ...(description === undefined ? {} : { description }),
      status,
    })
  }

  return rows.sort((left, right) => (left.key < right.key ? -1 : left.key > right.key ? 1 : 0))
}

export const deriveSkillsSurface = (scan: ScanResult | null, adapters: readonly AdapterDescriptor[]): SkillsSurface => {
  if (scan === null) return { kind: 'no-scan' }

  const rows = deriveSkillRows(scan)
  const sources = skillSourcesOf(scan, adapters)
  const warnings = warningsOf(sources)

  if (rows.length > 0) return { kind: 'rows', rows, warnings }

  const unreadable = sources.filter((source) => source.kindState === 'unreadable')
  if (unreadable.length > 0) return { kind: 'error', sources: unreadable }

  return { kind: 'empty', sources, warnings }
}
