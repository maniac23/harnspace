import type { PluginContents, PluginManifest } from '../../../shared/scan'
import type { PluginRow } from './plugins'

/**
 * The two shapes the screen shows a bundle's contents in, and the manifest
 * preview's projection (`docs/product/plugins-ux.md`). A bundle with nothing
 * inside, an unreadable manifest and a summary-only source each say so in
 * words; none of them renders as an empty chip row.
 */

export const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`

const CONTENT_KINDS = [
  { key: 'skills', one: 'skill', many: 'skills' },
  { key: 'commands', one: 'command', many: 'commands' },
  { key: 'agents', one: 'subagent', many: 'subagents' },
  { key: 'hooks', one: 'hook', many: 'hooks' },
  { key: 'mcpServers', one: 'MCP server', many: 'MCP servers' },
] as const satisfies readonly { key: keyof PluginContents; one: string; many: string }[]

export interface ContentCount {
  readonly key: keyof PluginContents
  readonly label: string
}

/** The non-zero contents of a bundle, in display order; empty when nothing is inside. */
export const contentCounts = (plugin: PluginRow): readonly ContentCount[] => {
  if (plugin.contents === undefined) return []
  return CONTENT_KINDS.flatMap((kind) => {
    const count = plugin.contents?.[kind.key] ?? 0
    return count > 0 ? [{ key: kind.key, label: plural(count, kind.one, kind.many) }] : []
  })
}

/** The three manifest fields the preview prints; never the manifest's text. */
export const manifestOf = (plugin: PluginRow): PluginManifest => ({
  name: plugin.name,
  ...(plugin.version === undefined ? {} : { version: plugin.version }),
  ...(plugin.description === undefined ? {} : { description: plugin.description }),
})

const absenceOf = (plugin: PluginRow): 'summary' | 'unknown' | 'empty' => {
  if (plugin.detail === 'summary') return 'summary'
  return plugin.contents === undefined ? 'unknown' : 'empty'
}

const DETAIL_FALLBACKS = {
  summary: 'Contents not read — this agent’s plugins have no bundle manifest.',
  unknown: 'Contents unknown — the manifest could not be read.',
  empty: 'Nothing inside — no skills, commands, subagents, hooks or MCP servers.',
} as const

const SHORT_FALLBACKS = {
  summary: 'No manifest — summary only.',
  unknown: 'Contents unknown.',
  empty: 'Nothing inside.',
} as const

export const contentsFallback = (plugin: PluginRow): string => DETAIL_FALLBACKS[absenceOf(plugin)]

export const contentsShortFallback = (plugin: PluginRow): string => SHORT_FALLBACKS[absenceOf(plugin)]

export const manifestLines = (plugin: PluginRow): readonly string[] =>
  JSON.stringify(manifestOf(plugin), null, 2).split('\n')

export const overviewLines = (plugin: PluginRow): readonly string[] => [
  `# ${plugin.name.charAt(0).toUpperCase()}${plugin.name.slice(1)}`,
  plugin.description ?? 'No description in the manifest.',
]
