import type { AdapterDescriptor, PluginDetail } from '../../../shared/adapters/types'
import { agentRank, type AgentId } from '../../../shared/agents'
import {
  normaliseResourceName,
  type HomePath,
  type Installation,
  type InstallationStatus,
  type ParsedResource,
  type PluginBundle,
  type Problem,
  type ScanResult,
} from '../../../shared/scan'
import { isPathOwnedBySource } from './source-path'
import { precedencePathOf } from './shadowed'

/**
 * The Plugins section's own derivation (`docs/product/plugins-ux.md`): a flat,
 * read-only inventory. One row is one Installation, because the same name can
 * be held by four agents or by two versions, and each is a separate bundle on
 * disk. Rows keep scan order — registry order, then normalised name, then path
 * — so the list has no sort control and nothing reorders under the filter.
 *
 * The capability, not the files on disk, decides how much a row may say:
 * `pluginDetail: 'full'` adds the manifest's facts and the bundle's contents,
 * while `'summary'` stops at name and location (`adapters.md`).
 */

export interface PluginRow {
  /** Stable for one plugin within one scan: its agent, source, path and name. */
  readonly key: string
  readonly agentId: AgentId
  readonly agentName: string
  readonly sourceId: string
  readonly name: string
  /** Manifest facts, only where the adapter reports `full` detail. */
  readonly version?: string
  readonly description?: string
  readonly path: HomePath
  readonly status: InstallationStatus
  readonly isShadowed: boolean
  /** The path of the copy that takes precedence, for a Shadowed Installation. */
  readonly precedencePath?: HomePath
  readonly problem?: Problem
  readonly detail: PluginDetail
  /** Bundle facts, only where the adapter reports `full` detail and read one. */
  readonly contents?: PluginBundle['contents']
  readonly modifiedAt?: string
}

export interface PluginWarning {
  readonly agentId: AgentId
  readonly agentName: string
  readonly sourceId: string
  readonly path: HomePath
  readonly reason: 'unreadable' | 'partial'
}

export interface PluginSource {
  readonly agentId: AgentId
  readonly agentName: string
  readonly sourceId: string
  readonly path: HomePath
  /** A folder the agent lists bundles from, not a config file naming them. */
  readonly isFolder: boolean
}

export type PluginsSurface =
  | { readonly kind: 'no-scan' }
  | { readonly kind: 'no-agents' }
  | {
      readonly kind: 'rows'
      readonly rows: readonly PluginRow[]
      readonly warnings: readonly PluginWarning[]
      /** Every plugin source of an available agent, for the empty state. */
      readonly sources: readonly PluginSource[]
    }

/**
 * One config file can hold many plugin entries, so the identity carries the
 * name as well as the path; the same string keys the resource lookup and the
 * row, so two identities cannot disagree about which plugin is which.
 */
const identityOf = (agentId: AgentId, sourceId: string, name: string, path: HomePath): string =>
  `${agentId}:${sourceId}:${path}:${normaliseResourceName(name)}`

const pluginResources = (scan: ScanResult): ReadonlyMap<string, ParsedResource> => {
  const resources = new Map<string, ParsedResource>()
  for (const resource of scan.resources) {
    if (resource.kind !== 'plugin') continue
    resources.set(identityOf(resource.agentId, resource.sourceId, resource.name, resource.path), resource)
  }
  return resources
}

const rowOf = (
  installation: Installation,
  descriptor: AdapterDescriptor,
  resources: ReadonlyMap<string, ParsedResource>,
  precedencePath: HomePath | undefined,
): PluginRow => {
  const key = identityOf(installation.agentId, installation.sourceId, installation.name, installation.resourcePath)
  const resource = resources.get(key)
  const detail: PluginDetail = descriptor.capabilities.pluginDetail === 'full' ? 'full' : 'summary'
  const manifest = detail === 'full' ? resource?.manifest : undefined
  const bundle = detail === 'full' ? resource?.bundle : undefined

  return {
    key,
    agentId: installation.agentId,
    agentName: descriptor.displayName,
    sourceId: installation.sourceId,
    name: installation.name,
    ...(manifest?.version === undefined ? {} : { version: manifest.version }),
    ...(manifest?.description === undefined ? {} : { description: manifest.description }),
    path: installation.resourcePath,
    status: installation.status,
    isShadowed: installation.shadowedBy !== undefined,
    ...(precedencePath === undefined ? {} : { precedencePath }),
    ...(installation.problem === undefined ? {} : { problem: installation.problem }),
    detail,
    ...(bundle === undefined ? {} : { contents: bundle.contents, modifiedAt: bundle.modifiedAt }),
  }
}

const compareRows = (left: PluginRow, right: PluginRow): number =>
  agentRank(left.agentId) - agentRank(right.agentId) ||
  (normaliseResourceName(left.name) < normaliseResourceName(right.name)
    ? -1
    : normaliseResourceName(left.name) > normaliseResourceName(right.name)
      ? 1
      : 0) ||
  (left.path < right.path ? -1 : left.path > right.path ? 1 : 0) ||
  (left.key < right.key ? -1 : left.key > right.key ? 1 : 0)

/**
 * A shadowed row names the copy that takes precedence, so the caption can point
 * at the path the user would otherwise have to hunt for. `shadowedBy` names a
 * source within the same agent, kind and normalised name, so the lookup narrows
 * to that group first.
 */
const precedencePaths = (installations: readonly Installation[]): ReadonlyMap<string, HomePath> => {
  const paths = new Map<string, HomePath>()
  const plugins = installations.filter((installation) => installation.kind === 'plugin')

  for (const installation of plugins) {
    if (installation.shadowedBy === undefined) continue
    const group = plugins.filter(
      (candidate) =>
        candidate.agentId === installation.agentId &&
        normaliseResourceName(candidate.name) === normaliseResourceName(installation.name),
    )
    const precedencePath = precedencePathOf(installation, group)
    if (precedencePath !== undefined) {
      paths.set(
        identityOf(installation.agentId, installation.sourceId, installation.name, installation.resourcePath),
        precedencePath,
      )
    }
  }

  return paths
}

const warn = (
  descriptor: AdapterDescriptor,
  sourceId: string,
  path: HomePath,
  problems: readonly Problem[],
): PluginWarning | undefined => {
  const owned = problems.filter((problem) => isPathOwnedBySource({ path }, problem.path))
  const reason = owned.some((problem) => problem.severity === 'kind-unavailable')
    ? ('unreadable' as const)
    : owned.some((problem) => problem.severity === 'kind-partial')
      ? ('partial' as const)
      : undefined
  if (reason === undefined) return undefined

  return {
    agentId: descriptor.agentId,
    agentName: descriptor.displayName,
    sourceId,
    path,
    reason,
  }
}

export const derivePluginsSurface = (
  scan: ScanResult | null,
  adapters: readonly AdapterDescriptor[],
): PluginsSurface => {
  if (scan === null) return { kind: 'no-scan' }
  if (scan.agents.length === 0) return { kind: 'no-agents' }

  const descriptors = new Map(adapters.map((descriptor) => [descriptor.agentId, descriptor]))
  const resources = pluginResources(scan)
  const precedences = precedencePaths(scan.installations)

  const rows: PluginRow[] = []
  const warnings: PluginWarning[] = []
  const sources: PluginSource[] = []

  for (const observation of scan.agents) {
    const descriptor = descriptors.get(observation.agentId)
    if (descriptor === undefined || descriptor.capabilities.plugin !== 'read') continue

    const pluginSources = descriptor.sources.filter((source) => source.kind === 'plugin')
    if (pluginSources.length === 0) continue

    if (observation.available) {
      for (const source of pluginSources) {
        sources.push({
          agentId: observation.agentId,
          agentName: descriptor.displayName,
          sourceId: source.id,
          path: source.path,
          isFolder: source.shape === 'dir',
        })
        const warning = warn(descriptor, source.id, source.path, scan.problems)
        if (warning !== undefined) warnings.push(warning)
      }
    }

    for (const installation of scan.installations) {
      if (installation.kind !== 'plugin' || installation.agentId !== observation.agentId) continue
      rows.push(
        rowOf(
          installation,
          descriptor,
          resources,
          precedences.get(
            identityOf(installation.agentId, installation.sourceId, installation.name, installation.resourcePath),
          ),
        ),
      )
    }
  }

  return { kind: 'rows', rows: rows.sort(compareRows), warnings, sources }
}
