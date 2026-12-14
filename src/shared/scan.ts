import { z } from 'zod'

import { AGENT_IDS } from './agents'
import { McpServerEntrySchema } from './mcp'

/**
 * `discovery.md`'s `ScanResult` and the values it carries. Everything here
 * crosses the bridge, so it is one schema per shape and the types are inferred
 * from it rather than declared twice. Resources, Installations and Problems
 * join the counts-bearing half the Dashboard already reads.
 */

export const RESOURCE_KINDS = ['skill', 'plugin', 'mcp'] as const

export type ResourceKind = (typeof RESOURCE_KINDS)[number]

/** What one agent's read of one kind produced, before any item is shown. */
export const KIND_STATES = ['ok', 'empty', 'unavailable', 'unreadable', 'partial'] as const

export type KindState = (typeof KIND_STATES)[number]

export const INSTALLATION_STATUSES = ['detected', 'managed', 'drifted', 'broken'] as const

export type InstallationStatus = (typeof INSTALLATION_STATUSES)[number]

/** Rank by precedence: Detected 0, Managed 1, Drifted 2, Broken 3. */
export const installationStatusRank = (status: InstallationStatus): number => INSTALLATION_STATUSES.indexOf(status)

export const SOURCE_ROLES = ['native', 'compat'] as const

export type SourceRole = (typeof SOURCE_ROLES)[number]

/**
 * The grouping key for one skill across sources and agents: NFC-normalised,
 * trimmed and casefolded (`discovery.md`). One implementation, because a
 * grouping key that disagrees with itself shows two rows for one skill.
 */
export const normaliseResourceName = (name: string): string => name.normalize('NFC').trim().toLowerCase()

/** The one spelling of a home-relative display path. */
export const HOME_PREFIX = '~/'

/** A home-relative path in its display form: the `~` prefix never resolves here. */
export type HomePath = `~/${string}`

/**
 * Zod checks the prefix at runtime but infers a plain string; the cast carries
 * the template-literal type the check enforces, so every path that crosses the
 * bridge is `HomePath` rather than `string` at both ends.
 */
export const HomePathSchema = z
  .string()
  .startsWith(HOME_PREFIX, 'a home path starts with ~/')
  .min(HOME_PREFIX.length + 1, 'a home path names something below the root') as unknown as z.ZodType<HomePath>

export const PROBLEM_SEVERITIES = ['absent', 'kind-unavailable', 'kind-partial', 'resource-broken'] as const

export type ProblemSeverity = (typeof PROBLEM_SEVERITIES)[number]

/**
 * Closed, per `adapters.md`. A new code is a deliberate change to that table,
 * never a local decision in a codec.
 */
export const PROBLEM_CODES = [
  'source-absent',
  'source-unreadable',
  'parse-error',
  'missing-manifest',
  'missing-required-field',
  'name-mismatch',
  'entry-invalid',
  'encoding-invalid',
  'escaping-symlink',
  'unresolvable-symlink',
  'too-large',
  'truncated-listing',
  'unclassified',
] as const

export type ProblemCode = (typeof PROBLEM_CODES)[number]

export const ProblemSchema = z
  .object({
    code: z.enum(PROBLEM_CODES),
    severity: z.enum(PROBLEM_SEVERITIES),
    path: HomePathSchema,
    /**
     * The entry a problem concerns inside a file that holds many resources, so
     * one invalid MCP entry does not make its siblings Broken. `id` on the
     * resource is the same key; absent for a file-level problem.
     */
    entry: z.string().min(1).optional(),
    message: z.string(),
  })
  .strict()

export type Problem = z.infer<typeof ProblemSchema>

/**
 * The three manifest fields the plugin inventory shows (`adapters.md`). A
 * plugin without a manifest is still a resource, so this is optional on the
 * resource and never on a manifest that was read.
 */
export const PluginManifestSchema = z
  .object({
    name: z.string().min(1),
    version: z.string().optional(),
    description: z.string().optional(),
  })
  .strict()

export type PluginManifest = z.infer<typeof PluginManifestSchema>

/**
 * What a plugin bundle holds, counted from the bundle rather than from its
 * manifest (`adapters.md`). Present exactly when the manifest was read: a
 * bundle whose walk hit the cap or an unparsable nested file reports no
 * contents at all, because unknown is not zero.
 */
export const PluginContentsSchema = z
  .object({
    skills: z.number().int().nonnegative(),
    commands: z.number().int().nonnegative(),
    agents: z.number().int().nonnegative(),
    hooks: z.number().int().nonnegative(),
    mcpServers: z.number().int().nonnegative(),
  })
  .strict()

export type PluginContents = z.infer<typeof PluginContentsSchema>

export const PluginBundleSchema = z
  .object({
    contents: PluginContentsSchema,
    /** ISO 8601, the newest file time the walk saw. Never a folder's own time. */
    modifiedAt: z.iso.datetime(),
  })
  .strict()

export type PluginBundle = z.infer<typeof PluginBundleSchema>

/**
 * One file of a resource, with the size the detail pane prints. `path` is the
 * display path; a skill's tree is listed once and shared by every Installation
 * over it.
 */
export const ResourceFileSchema = z
  .object({
    path: HomePathSchema,
    size: z.number().int().nonnegative(),
  })
  .strict()

export type ResourceFile = z.infer<typeof ResourceFileSchema>

/**
 * One parsed unit of disk, shared by every Installation that arrived through
 * the same resolved path. `files` is the skill's own listing, not a scan of the
 * source, so a preview can count what a write would copy.
 *
 * `frontmatter` and `treeHash` are the detail pane's facts. The hash exists only
 * for skills whose content is compared (more than one copy of the name); the
 * body is never read into the result.
 *
 * MCP is the exception to "one resource per path": one config file holds many
 * entries, so its resources are keyed by (path, kind, name) instead.
 */
export const ParsedResourceSchema = z
  .object({
    agentId: z.enum(AGENT_IDS),
    kind: z.enum(RESOURCE_KINDS),
    sourceId: z.string().min(1),
    /** Per agent, may be path-derived; never persisted. */
    id: z.string().min(1),
    name: z.string().min(1),
    description: z.string().optional(),
    path: HomePathSchema,
    /**
     * For a linked entry, where the link points in its display form (`~/…`
     * inside the home root, absolute outside it), or where it would point when
     * dead. A plain path: the referent may sit outside the home root
     * (`discovery.md`).
     */
    linkTarget: z.string().min(1).optional(),
    files: z.array(ResourceFileSchema).optional(),
    /** Top-level keys and their display values, in file order. */
    frontmatter: z.record(z.string(), z.string()).optional(),
    /** `treeHash` of this resource, when a name has more than one copy. */
    treeHash: z.string().optional(),
    manifest: PluginManifestSchema.optional(),
    bundle: PluginBundleSchema.optional(),
    mcp: McpServerEntrySchema.optional(),
  })
  .strict()

export type ParsedResource = z.infer<typeof ParsedResourceSchema>

/**
 * What a recorded install carries into the detail pane. Only Managed and
 * Drifted Installations have one: the record is what makes them those statuses
 * (`discovery.md`).
 */
export const ManagedInstallationSchema = z
  .object({
    installedAt: z.string().min(1),
    origin: z.string().min(1),
  })
  .strict()

export type ManagedInstallation = z.infer<typeof ManagedInstallationSchema>

export const InstallationSchema = z
  .object({
    agentId: z.enum(AGENT_IDS),
    sourceId: z.string().min(1),
    role: z.enum(SOURCE_ROLES),
    kind: z.enum(RESOURCE_KINDS),
    name: z.string().min(1),
    /** The `ParsedResource.path` this row points at. */
    resourcePath: HomePathSchema,
    resolvedPath: z.string().min(1),
    /**
     * For a linked installation, where it points (`~/…` inside the home root,
     * absolute otherwise); a skill reached through a linked folder carries the
     * referent path it really sits at (`skills-ux.md`).
     */
    linkTarget: z.string().min(1).optional(),
    status: z.enum(INSTALLATION_STATUSES),
    shadowedBy: z.string().optional(),
    problem: ProblemSchema.optional(),
    managed: ManagedInstallationSchema.optional(),
  })
  .strict()

export type Installation = z.infer<typeof InstallationSchema>

export const ScanCountersSchema = z
  .object({
    filesRead: z.number().int().nonnegative(),
    sourcesRead: z.number().int().nonnegative(),
    sourcesAbsent: z.number().int().nonnegative(),
    sourcesUnreadable: z.number().int().nonnegative(),
    installationsProduced: z.number().int().nonnegative(),
    shadowed: z.number().int().nonnegative(),
  })
  .strict()

export type ScanCounters = z.infer<typeof ScanCountersSchema>

export const AgentObservationSchema = z
  .object({
    agentId: z.enum(AGENT_IDS),
    available: z.boolean(),
    kinds: z.record(z.enum(RESOURCE_KINDS), z.enum(KIND_STATES)),
    counts: z.record(z.enum(RESOURCE_KINDS), z.number().int().nonnegative()),
  })
  .strict()

export type AgentObservation = z.infer<typeof AgentObservationSchema>

export const ScanResultSchema = z
  .object({
    generation: z.number().int().nonnegative(),
    startedAt: z.iso.datetime(),
    completedAt: z.iso.datetime(),
    agents: z.array(AgentObservationSchema),
    resources: z.array(ParsedResourceSchema),
    installations: z.array(InstallationSchema),
    problems: z.array(ProblemSchema),
    counters: ScanCountersSchema,
  })
  .strict()

export type ScanResult = z.infer<typeof ScanResultSchema>
