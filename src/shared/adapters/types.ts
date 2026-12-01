import type { AgentId } from '../agents'
import type { HomePath, ParsedResource, Problem, ResourceKind, SourceRole } from '../scan'

/**
 * `adapters.md`'s contract, data half. A descriptor is portable and inert: the
 * registry is the only place a codec is attached, and nothing here imports
 * Electron or `fs`.
 */

export const CAPABILITY_READ = ['none', 'read', 'read+write'] as const

export type SkillCapability = (typeof CAPABILITY_READ)[number]

/**
 * Whether what an adapter reads has been confirmed against the real agent.
 * Closed on purpose: `unverified` is a fact the UI states, not a synonym for
 * "beta". The variant carries the note, so an unverified adapter cannot exist
 * without saying what is unproven, and proving the read path changes this one
 * field (`adapters.md`).
 */
export type AdapterVerification =
  { readonly status: 'verified' } | { readonly status: 'unverified'; readonly note: string }

export type ReadCapability = 'none' | 'read'
export type PluginDetail = 'full' | 'summary'
export type McpView = 'snippet' | 'none'

export interface Capabilities {
  readonly skill: SkillCapability
  readonly plugin: ReadCapability
  readonly mcp: ReadCapability
  /** Present exactly when `plugin` is `read`; `none` has no detail to show. */
  readonly pluginDetail?: PluginDetail
  /** Present exactly when `mcp` is `read`; `none` has no snippet to show. */
  readonly mcpView?: McpView
}

export const SOURCE_SHAPES = ['dir', 'file'] as const

export type SourceShape = (typeof SOURCE_SHAPES)[number]

export const SOURCE_FORMATS = ['skill-md', 'json', 'jsonc', 'toml'] as const

export type SourceFormat = (typeof SOURCE_FORMATS)[number]

export const SKILL_LAYOUTS = ['skill-dir', 'flat-or-nested'] as const

export type SkillLayout = (typeof SKILL_LAYOUTS)[number]

export interface PluginRoot {
  /** Levels from the source path to a plugin directory. */
  readonly depth: number
  /** Manifest path relative to the plugin directory. */
  readonly manifest: string
}

export interface SourceDescriptor {
  readonly id: string
  readonly kind: ResourceKind
  readonly path: HomePath
  readonly role: SourceRole
  readonly shape: SourceShape
  readonly format: SourceFormat
  readonly layout?: SkillLayout
  readonly pluginRoot?: PluginRoot
  /** For a plugin list held in a config file: the key path to its array. */
  readonly pluginList?: string
  readonly slice?: string
  /** Keys at the slice that are containers, not entries. MCP only. */
  readonly exclude?: readonly string[]
}

export interface AdapterDescriptor {
  readonly agentId: AgentId
  readonly displayName: string
  /** Whether the adapter's read path is proven against the real agent. */
  readonly verification: AdapterVerification
  readonly rootPath: readonly HomePath[]
  readonly capabilities: Capabilities
  readonly sources: readonly SourceDescriptor[]
}

export interface SourceReadResult {
  readonly sourceId: string
  readonly status: 'read' | 'absent' | 'unreadable'
  readonly resources: readonly ParsedResource[]
  readonly problems: readonly Problem[]
  /**
   * Files the reader walked that are not listed on a resource. A plugin bundle
   * counts every file for `modifiedAt`, so its cost reaches the scan counter
   * without carrying the whole tree.
   */
  readonly filesRead?: number
}
