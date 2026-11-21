import type { ResourceKind } from '../../../shared/scan'

/**
 * One spelling of each kind's label for the screens that name a resource.
 * Singular for a row, plural for a count; "MCP server" is the glossary's term.
 */
export const RESOURCE_KIND_LABELS: Readonly<Record<ResourceKind, string>> = {
  skill: 'Skill',
  plugin: 'Plugin',
  mcp: 'MCP server',
}

export const RESOURCE_KIND_PLURALS: Readonly<Record<ResourceKind, string>> = {
  skill: 'Skills',
  plugin: 'Plugins',
  mcp: 'MCP servers',
}
