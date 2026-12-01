import { z } from 'zod'

import { AGENT_IDS } from '../agents'
import { HomePathSchema, RESOURCE_KINDS, SOURCE_ROLES } from '../scan'
import { CAPABILITY_READ, SKILL_LAYOUTS, SOURCE_FORMATS, SOURCE_SHAPES } from './types'

/**
 * The descriptor is validated when the registry is imported. A malformed one is
 * a programming error, so it fails loudly rather than degrading at runtime
 * (`adapters.md`).
 */

const AdapterVerificationSchema = z.union([
  z.object({ status: z.literal('verified') }).strict(),
  z.object({ status: z.literal('unverified'), note: z.string().min(1) }).strict(),
])

const CapabilitiesSchema = z
  .object({
    skill: z.enum(CAPABILITY_READ),
    plugin: z.enum(['none', 'read']),
    mcp: z.enum(['none', 'read']),
    pluginDetail: z.enum(['full', 'summary']).optional(),
    mcpView: z.enum(['snippet', 'none']).optional(),
  })
  .strict()
  .superRefine((capabilities, context) => {
    if (capabilities.plugin === 'none' && capabilities.pluginDetail !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['pluginDetail'],
        message: 'pluginDetail is meaningless when plugin is none',
      })
    }
    if (capabilities.plugin === 'read' && capabilities.pluginDetail === undefined) {
      context.addIssue({ code: 'custom', path: ['pluginDetail'], message: 'plugin read needs a detail level' })
    }
    if (capabilities.mcp === 'none' && capabilities.mcpView !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['mcpView'],
        message: 'mcpView is meaningless when mcp is none',
      })
    }
    if (capabilities.mcp === 'read' && capabilities.mcpView === undefined) {
      context.addIssue({ code: 'custom', path: ['mcpView'], message: 'mcp read needs a view level' })
    }
  })

const PluginRootSchema = z
  .object({
    depth: z.number().int().min(1),
    manifest: z.string().min(1),
  })
  .strict()

const SourceDescriptorSchema = z
  .object({
    id: z.string().regex(/^[a-z]+-[a-z]+(?:-[a-z0-9]+)*$/, 'a source id is <kind>-<role>[-<qualifier>]'),
    kind: z.enum(RESOURCE_KINDS),
    path: HomePathSchema,
    role: z.enum(SOURCE_ROLES),
    shape: z.enum(SOURCE_SHAPES),
    format: z.enum(SOURCE_FORMATS),
    layout: z.enum(SKILL_LAYOUTS).optional(),
    pluginRoot: PluginRootSchema.optional(),
    pluginList: z.string().min(1).optional(),
    slice: z.string().min(1).optional(),
    exclude: z.array(z.string().min(1)).readonly().optional(),
  })
  .strict()
  .superRefine((source, context) => {
    if (source.kind === 'skill' && source.shape !== 'dir') {
      context.addIssue({ code: 'custom', path: ['shape'], message: 'a skill source is a directory' })
    }
    if (source.kind === 'plugin' && source.shape === 'file' && source.pluginList === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['pluginList'],
        message: 'a plugin file needs the key path to its list',
      })
    }
    if (source.kind === 'plugin' && source.shape === 'dir' && source.pluginList !== undefined) {
      context.addIssue({ code: 'custom', path: ['pluginList'], message: 'pluginList belongs to a plugin file' })
    }
    if (source.kind === 'plugin' && source.shape === 'file' && source.format !== 'json' && source.format !== 'jsonc') {
      context.addIssue({ code: 'custom', path: ['format'], message: 'a plugin list is JSON or JSONC' })
    }
    if (source.kind === 'mcp' && source.shape !== 'file') {
      context.addIssue({ code: 'custom', path: ['shape'], message: 'an MCP source is a file' })
    }
    if (source.kind === 'mcp' && source.slice === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['slice'],
        message: 'an MCP source needs the slice holding its server map',
      })
    }
    if (source.kind !== 'mcp' && source.exclude !== undefined) {
      context.addIssue({ code: 'custom', path: ['exclude'], message: 'exclude belongs to an MCP source' })
    }
    if (source.kind !== 'skill' && source.layout !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['layout'],
        message: 'layout belongs to a skill source',
      })
    }
    if (source.layout !== undefined && source.shape !== 'dir') {
      context.addIssue({ code: 'custom', path: ['layout'], message: 'a skill layout needs shape: dir' })
    }
    if (source.kind === 'skill' && source.shape === 'dir' && source.layout === undefined) {
      context.addIssue({ code: 'custom', path: ['layout'], message: 'a skill directory needs a layout' })
    }
    if (source.kind !== 'plugin' && source.pluginRoot !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['pluginRoot'],
        message: 'pluginRoot belongs to a plugin source',
      })
    }
    if (source.kind !== 'plugin' && source.pluginList !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['pluginList'],
        message: 'pluginList belongs to a plugin source',
      })
    }
    if (source.pluginRoot !== undefined && source.shape !== 'dir') {
      context.addIssue({ code: 'custom', path: ['pluginRoot'], message: 'pluginRoot needs shape: dir' })
    }
    if (source.kind !== 'mcp' && source.slice !== undefined) {
      context.addIssue({ code: 'custom', path: ['slice'], message: 'slice belongs to an mcp source' })
    }
    if (source.slice !== undefined && source.shape !== 'file') {
      context.addIssue({ code: 'custom', path: ['slice'], message: 'slice needs shape: file' })
    }
  })

export const AdapterDescriptorSchema = z
  .object({
    agentId: z.enum(AGENT_IDS),
    displayName: z.string().min(1),
    verification: AdapterVerificationSchema,
    rootPath: z.array(HomePathSchema).min(1).readonly(),
    capabilities: CapabilitiesSchema,
    sources: z.array(SourceDescriptorSchema).readonly(),
  })
  .strict()
  .superRefine((descriptor, context) => {
    const { capabilities, sources } = descriptor

    const capabilityFor = { skill: capabilities.skill, plugin: capabilities.plugin, mcp: capabilities.mcp }
    for (const kind of RESOURCE_KINDS) {
      const hasSources = sources.some((source) => source.kind === kind)
      const capability = capabilityFor[kind]
      if (capability === 'none' && hasSources) {
        context.addIssue({
          code: 'custom',
          path: ['capabilities', kind],
          message: `a ${kind} source cannot exist without the ${kind} capability`,
        })
      }
      if (capability !== 'none' && !hasSources) {
        context.addIssue({
          code: 'custom',
          path: ['capabilities', kind],
          message: `the ${kind} capability needs a source to read`,
        })
      }
    }

    const ids = new Set<string>()
    for (const [index, source] of sources.entries()) {
      if (ids.has(source.id)) {
        context.addIssue({
          code: 'custom',
          path: ['sources', index, 'id'],
          message: `duplicate source id: ${source.id}`,
        })
      }
      ids.add(source.id)
    }

    if (capabilities.skill === 'read+write') {
      const nativeSkillSources = sources.filter((source) => source.kind === 'skill' && source.role === 'native')
      if (nativeSkillSources.length !== 1) {
        context.addIssue({
          code: 'custom',
          path: ['sources'],
          message: 'a writable agent needs exactly one native skill source, which is its install target',
        })
      }
    }
  })
