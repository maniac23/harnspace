import type { AdapterDescriptor } from '../../../shared/adapters/types'
import { agentRank, type AgentId } from '../../../shared/agents'
import {
  installationStatusRank,
  normaliseResourceName,
  type HomePath,
  type Installation as ScanInstallation,
  type InstallationStatus,
  type KindState,
  type ManagedInstallation,
  type ParsedResource,
  type Problem,
  type ScanResult,
  type SourceRole,
} from '../../../shared/scan'
import { agentDisplayName } from './agents'
import { precedencePathOf } from './shadowed'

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
  | { readonly kind: 'no-agents' }
  | { readonly kind: 'rows'; readonly rows: readonly SkillRow[]; readonly warnings: readonly SkillSourceWarning[] }
  | {
      readonly kind: 'empty'
      readonly sources: readonly SkillSource[]
      readonly warnings: readonly SkillSourceWarning[]
    }
  | {
      readonly kind: 'error'
      readonly sources: readonly SkillSource[]
      readonly warnings: readonly SkillSourceWarning[]
    }

export const STATUS_LABELS: Readonly<Record<InstallationStatus, string>> = {
  detected: 'Detected',
  managed: 'Managed',
  drifted: 'Drifted',
  broken: 'Broken',
}

/** The detail header's summary word for a skill with nothing to fix. */
export type SkillStatusKey = InstallationStatus | 'healthy'

export const SKILL_STATUS_LABELS: Readonly<Record<SkillStatusKey, string>> = {
  ...STATUS_LABELS,
  healthy: 'Healthy',
}

/** The list's status chips, in the order `skills-ux.md` renders them. */
export type StatusFacet = 'all' | 'managed' | 'detected' | 'issues'

export const STATUS_FACETS: readonly StatusFacet[] = ['all', 'managed', 'detected', 'issues']

export const STATUS_FACET_LABELS: Readonly<Record<StatusFacet, string>> = {
  all: 'All',
  managed: 'Managed',
  detected: 'Detected',
  issues: 'Issues',
}

/** `Issues` is the pair a user has to act on, so it is one chip, not two. */
export const matchesFacet = (status: InstallationStatus, facet: StatusFacet): boolean => {
  switch (facet) {
    case 'all':
      return true
    case 'managed':
      return status === 'managed'
    case 'detected':
      return status === 'detected'
    case 'issues':
      return status === 'drifted' || status === 'broken'
  }
}

export type FacetCounts = Readonly<Record<StatusFacet, number>>

/** Each chip counts what selecting it would show, so a count never promises a hidden row. */
export const countFacets = (rows: readonly SkillRow[]): FacetCounts => ({
  all: rows.length,
  managed: rows.filter((row) => matchesFacet(row.status, 'managed')).length,
  detected: rows.filter((row) => matchesFacet(row.status, 'detected')).length,
  issues: rows.filter((row) => matchesFacet(row.status, 'issues')).length,
})

/** The tuple orders Detected < Managed < Drifted < Broken, so its index is the rank. */
const worse = (left: InstallationStatus, right: InstallationStatus): InstallationStatus =>
  installationStatusRank(right) > installationStatusRank(left) ? right : left

const byPath = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0)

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

/**
 * Skill Installations grouped by normalised name, in the scan's own order. Rows
 * and the detail both start here, so a row and its pane cannot disagree about
 * which Installations make up one skill.
 */
const skillGroups = (scan: ScanResult): ReadonlyMap<string, readonly ScanInstallation[]> => {
  const groups = new Map<string, ScanInstallation[]>()

  for (const installation of scan.installations) {
    if (installation.kind !== 'skill') continue
    const key = normaliseResourceName(installation.name)
    const group = groups.get(key)
    if (group === undefined) groups.set(key, [installation])
    else group.push(installation)
  }

  return groups
}

export const deriveSkillRows = (scan: ScanResult | null): SkillRow[] => {
  if (scan === null) return []

  const descriptions = new Map<HomePath, string>()
  for (const resource of scan.resources) {
    if (resource.description !== undefined && resource.description !== '') {
      descriptions.set(resource.path, resource.description)
    }
  }

  const rows: SkillRow[] = []
  for (const [key, group] of skillGroups(scan)) {
    const ordered = group
      .filter((installation) => installation.shadowedBy === undefined)
      .sort((left, right) => agentRank(left.agentId) - agentRank(right.agentId))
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

  return rows.sort((left, right) => byPath(left.key, right.key))
}

export interface SkillFileEntry {
  /** Relative to the skill directory, or the file itself for a flat skill. */
  readonly path: string
  readonly size: number
}

export interface SkillFrontmatterEntry {
  readonly key: string
  readonly value: string
}

export interface SkillInstallationView {
  /** Stable for the selected skill within one scan. */
  readonly key: string
  readonly agentId: AgentId
  readonly agentName: string
  readonly sourceId: string
  readonly role: SourceRole
  readonly path: HomePath
  /** For a linked installation, where the link points (`skills-ux.md`). */
  readonly linkTarget?: string
  readonly status: InstallationStatus
  readonly isShadowed: boolean
  /** The path of the copy that takes precedence, for a Shadowed Installation. */
  readonly precedencePath?: HomePath
  /** The first earlier copy with equal content and a different path. */
  readonly identicalTo?: string
  readonly managed?: ManagedInstallation
}

export interface SkillDetail {
  readonly key: string
  readonly name: string
  readonly description?: string
  /** Non-shadowed Installations; the skill's own count. */
  readonly agents: number
  readonly primaryPath: HomePath
  readonly files: readonly SkillFileEntry[]
  readonly frontmatter: readonly SkillFrontmatterEntry[]
  readonly installations: readonly SkillInstallationView[]
  /** The first live `resource-broken` problem, which the notice explains. */
  readonly problem?: Problem
}

const relativeToSkill = (path: HomePath, root: HomePath): string => {
  if (path === root) return path.split('/').slice(-1)[0] ?? path
  const prefix = `${root}/`
  return path.startsWith(prefix) ? path.slice(prefix.length) : path
}

/**
 * One skill's detail, derived from the same pushed scan as its row. Installation
 * order is the scan's own rule — agents in registry order, then resolved path —
 * and the identical caption is evidence only: it never merges or reorders rows
 * (`docs/product/skills-ux.md`).
 */
export const deriveSkillDetail = (
  scan: ScanResult | null,
  key: string,
  adapters: readonly AdapterDescriptor[],
): SkillDetail | undefined => {
  if (scan === null) return undefined

  const group = skillGroups(scan).get(key)
  if (group === undefined) return undefined

  const installations = [...group].sort(
    (left, right) =>
      agentRank(left.agentId) - agentRank(right.agentId) || byPath(left.resolvedPath, right.resolvedPath),
  )
  if (installations.length === 0) return undefined

  const resources = new Map<HomePath, ParsedResource>()
  for (const resource of scan.resources) {
    if (resource.kind === 'skill') resources.set(resource.path, resource)
  }

  const live = installations.filter((installation) => installation.shadowedBy === undefined)
  if (live.length === 0) return undefined

  const primary = live[0] ?? installations[0]
  if (primary === undefined) return undefined
  const resource = resources.get(primary.resourcePath)
  if (resource === undefined) return undefined

  const views: SkillInstallationView[] = installations.map((installation, index) => {
    const hash = resources.get(installation.resourcePath)?.treeHash
    const identicalTo = installations.slice(0, index).find((candidate) => {
      const candidateHash = resources.get(candidate.resourcePath)?.treeHash
      return (
        candidate.resourcePath !== installation.resourcePath &&
        hash !== undefined &&
        candidateHash !== undefined &&
        candidateHash === hash
      )
    })
    const precedencePath = precedencePathOf(installation, installations)

    const managed =
      installation.managed === undefined || (installation.status !== 'managed' && installation.status !== 'drifted')
        ? undefined
        : installation.managed

    return {
      key: `${installation.agentId}:${installation.sourceId}:${installation.resourcePath}`,
      agentId: installation.agentId,
      agentName: agentDisplayName(adapters, installation.agentId),
      sourceId: installation.sourceId,
      role: installation.role,
      path: installation.resourcePath,
      ...(installation.linkTarget === undefined ? {} : { linkTarget: installation.linkTarget }),
      status: installation.status,
      isShadowed: installation.shadowedBy !== undefined,
      ...(precedencePath === undefined ? {} : { precedencePath }),
      ...(identicalTo === undefined ? {} : { identicalTo: agentDisplayName(adapters, identicalTo.agentId) }),
      ...(managed === undefined ? {} : { managed }),
    }
  })

  const problem = [...live, ...installations].find((installation) => installation.problem !== undefined)?.problem

  return {
    key,
    name: primary.name,
    ...(resource.description === undefined || resource.description === '' ? {} : { description: resource.description }),
    agents: live.length,
    primaryPath: primary.resourcePath,
    files: (resource.files ?? []).map((file) => ({ path: relativeToSkill(file.path, resource.path), size: file.size })),
    frontmatter: Object.entries(resource.frontmatter ?? {}).map(([entryKey, value]) => ({ key: entryKey, value })),
    installations: views,
    ...(problem === undefined ? {} : { problem }),
  }
}

export const deriveSkillsSurface = (scan: ScanResult | null, adapters: readonly AdapterDescriptor[]): SkillsSurface => {
  if (scan === null) return { kind: 'no-scan' }

  if (scan.agents.length === 0) return { kind: 'no-agents' }

  const rows = deriveSkillRows(scan)
  const sources = skillSourcesOf(scan, adapters)
  const warnings = warningsOf(sources)

  if (rows.length > 0) return { kind: 'rows', rows, warnings }

  const unreadable = sources.filter((source) => source.kindState === 'unreadable')
  if (unreadable.length > 0) return { kind: 'error', sources: unreadable, warnings }

  return { kind: 'empty', sources, warnings }
}
