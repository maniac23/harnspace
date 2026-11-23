/**
 * The route table `docs/architecture/renderer-host.md` owns, split by what has
 * shipped.
 *
 * `router.ts` builds its table from `SHIPPED_ROUTE_PATHS`, and the attention
 * link test resolves every derived href against both maps, so a link and its
 * destination cannot drift apart without a failing test. These are plain
 * strings, not components, so the node test environment can read them.
 */
export const SHIPPED_ROUTE_PATHS = {
  dashboard: '/dashboard',
  skills: '/skills',
  skillDetail: '/skills/:name',
  plugins: '/plugins',
  mcp: '/mcp',
  mcpDetail: '/mcp/:name',
  agents: '/agents',
  settingsAbout: '/settings/about',
  settingsBackups: '/settings/backups',
  setup: '/setup/:step',
} as const

/**
 * Routes the table names that no screen has shipped for yet. A derived link may
 * point at one of these only while its issue is open; adding one here is the
 * explicit decision that otherwise happens in a review comment. About landed
 * with Setup (#43); the rest of Settings — its redirect, General and Agents —
 * lands with #44.
 */
export const PENDING_ROUTE_PATHS: Readonly<Record<string, string>> = {
  settings: '/settings',
  settingsGeneral: '/settings/general',
  settingsAgents: '/settings/agents',
}
