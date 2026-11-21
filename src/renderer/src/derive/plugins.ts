import type { AdapterDescriptor } from '../../../shared/adapters/types'
import type { AgentId } from '../../../shared/agents'
import {
  normaliseResourceName,
  type HomePath,
  type Installation,
  type InstallationStatus,
  type KindState,
  type ParsedResource,
  type Problem,
  type ScanResult,
} from '../../../shared/scan'

/**
 * The Plugins section's own derivation (`docs/product/scope.md`, Plugins): a
 * read-only inventory grouped by agent. It is kept out of the store and the
 * view so it can be asserted without a DOM, and it reads only the one pushed
 * `AppState` — no channel is asked per plugin.
 *
 * The capability, not the files on disk, decides how much a row may say:
 * `pluginDetail: 'full'` adds the manifest's version and description, while
 * `'summary'` stops at name and location (`adapters.md`). OpenCode's JS/TS
 * modules are the summary case, and they are listed rather than omitted.
 */

export interface PluginRow {
  /** Stable for one plugin within one scan: its agent, source, path and name. */
  readonly key: string
  readonly agentId: AgentId
  readonly sourceId: string
  readonly name: string
  /** Manifest facts, only where the adapter reports `full` detail. */
  readonly version?: string
  readonly description?: string
  readonly path: HomePath
  readonly status: InstallationStatus
  readonly isShadowed: boolean
  readonly problem?: Problem
}

export interface PluginGroup {
  readonly agentId: AgentId
  readonly agentName: string
  /** Non-shadowed Installations, as the group's own count. */
  readonly count: number
  readonly kindState: KindState
  /** The source the scan failed to read, when its problem named one. */
  readonly unreadableSourceId?: string
  readonly rows: readonly PluginRow[]
}

export interface PluginSource {
  readonly agentId: AgentId
  readonly agentName: string
  readonly sourceId: string
  readonly path: HomePath
}

export type PluginsSurface =
  | { readonly kind: 'no-scan' }
  | { readonly kind: 'no-agents' }
  | { readonly kind: 'groups'; readonly groups: readonly PluginGroup[] }
  | { readonly kind: 'empty'; readonly sources: readonly PluginSource[] }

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
): PluginRow => {
  const key = identityOf(installation.agentId, installation.sourceId, installation.name, installation.resourcePath)
  const resource = resources.get(key)
  const manifest = descriptor.capabilities.pluginDetail === 'full' ? resource?.manifest : undefined

  return {
    key,
    agentId: installation.agentId,
    sourceId: installation.sourceId,
    name: installation.name,
    ...(manifest?.version === undefined ? {} : { version: manifest.version }),
    ...(manifest?.description === undefined ? {} : { description: manifest.description }),
    path: installation.resourcePath,
    status: installation.status,
    isShadowed: installation.shadowedBy !== undefined,
    ...(installation.problem === undefined ? {} : { problem: installation.problem }),
  }
}

/**
 * The problem names a path, not a source, so a source owns every path beneath
 * it. A bundle source reports an unreadable subdirectory this way, and a
 * plain directory source reports its own path.
 */
const ownsPath = (source: { readonly path: HomePath }, problemPath: HomePath): boolean =>
  problemPath === source.path || problemPath.startsWith(`${source.path}/`)

const unreadableSourceOf = (descriptor: AdapterDescriptor, problems: readonly Problem[]): string | undefined =>
  descriptor.sources
    .filter((source) => source.kind === 'plugin')
    .find((source) =>
      problems.some((problem) => problem.severity === 'kind-unavailable' && ownsPath(source, problem.path)),
    )?.id

/**
 * An agent is a group. It is listed when it holds a plugin or when its plugin
 * kind is unreadable or partial, so a degradation stays visible without five
 * empty cards saying nothing. Only a folder the scan actually opened is named
 * in the empty state; an unavailable agent contributes nothing, as it does to
 * every count.
 */
export const derivePluginsSurface = (
  scan: ScanResult | null,
  adapters: readonly AdapterDescriptor[],
): PluginsSurface => {
  if (scan === null) return { kind: 'no-scan' }
  if (scan.agents.length === 0) return { kind: 'no-agents' }

  const descriptors = new Map(adapters.map((descriptor) => [descriptor.agentId, descriptor]))
  const resources = pluginResources(scan)

  const groups: PluginGroup[] = []
  const sources: PluginSource[] = []

  for (const observation of scan.agents) {
    const descriptor = descriptors.get(observation.agentId)
    if (descriptor === undefined || descriptor.capabilities.plugin !== 'read') continue

    const pluginSources = descriptor.sources.filter((source) => source.kind === 'plugin')
    if (pluginSources.length === 0) continue

    const agentName = descriptor.displayName
    if (observation.available) {
      sources.push(
        ...pluginSources.map((source) => ({
          agentId: observation.agentId,
          agentName,
          sourceId: source.id,
          path: source.path,
        })),
      )
    }

    const rows = scan.installations
      .filter((installation) => installation.kind === 'plugin' && installation.agentId === observation.agentId)
      .map((installation) => rowOf(installation, descriptor, resources))

    const kindState = observation.kinds.plugin
    if (rows.length === 0 && kindState !== 'unreadable' && kindState !== 'partial') continue

    const unreadableSourceId = kindState === 'unreadable' ? unreadableSourceOf(descriptor, scan.problems) : undefined

    groups.push({
      agentId: observation.agentId,
      agentName,
      count: rows.filter((row) => !row.isShadowed).length,
      kindState,
      ...(unreadableSourceId === undefined ? {} : { unreadableSourceId }),
      rows,
    })
  }

  return groups.length > 0 ? { kind: 'groups', groups } : { kind: 'empty', sources }
}
