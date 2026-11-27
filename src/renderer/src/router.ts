import { createRouter, type RouteRecordRaw, type RouterHistory } from 'vue-router'

import { SHIPPED_ROUTE_PATHS } from './routes'
import AboutView from './views/AboutView.vue'
import AgentsView from './views/AgentsView.vue'
import BackupsView from './views/BackupsView.vue'
import DashboardView from './views/DashboardView.vue'
import McpDetailView from './views/McpDetailView.vue'
import McpView from './views/McpView.vue'
import NotFoundView from './views/NotFoundView.vue'
import PluginDetailView from './views/PluginDetailView.vue'
import PluginsPlaceholderView from './views/PluginsPlaceholderView.vue'
import PluginsView from './views/PluginsView.vue'
import SettingsAgentsView from './views/SettingsAgentsView.vue'
import SettingsGeneralView from './views/SettingsGeneralView.vue'
import SetupView from './views/SetupView.vue'
import SkillDetailView from './views/SkillDetailView.vue'
import SkillsPlaceholderView from './views/SkillsPlaceholderView.vue'
import SkillsView from './views/SkillsView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    /** Renders the shared navigation column (`renderer-host.md`, The navigation column). */
    readonly hasNavigation?: boolean
  }
}

/**
 * The routes this build registers. The skills detail is a child of the section
 * route, so the toolbar and list stay mounted while the selection changes
 * (`docs/architecture/renderer-host.md`). Names that do not exist yet are in
 * `routes.ts`'s pending list and land on NotFound rather than redirecting: a
 * stale link should leave evidence, not erase it.
 */
export const routes: RouteRecordRaw[] = [
  { path: '/', redirect: SHIPPED_ROUTE_PATHS.dashboard },
  {
    path: SHIPPED_ROUTE_PATHS.dashboard,
    name: 'dashboard',
    component: DashboardView,
    meta: { hasNavigation: true },
  },
  {
    path: SHIPPED_ROUTE_PATHS.skills,
    component: SkillsView,
    meta: { hasNavigation: true },
    children: [
      { path: '', name: 'skills', component: SkillsPlaceholderView },
      { path: ':name', name: 'skill-detail', component: SkillDetailView },
    ],
  },
  { path: SHIPPED_ROUTE_PATHS.agents, name: 'agents', component: AgentsView, meta: { hasNavigation: true } },
  {
    path: SHIPPED_ROUTE_PATHS.plugins,
    component: PluginsView,
    meta: { hasNavigation: true },
    children: [
      { path: '', name: 'plugins', component: PluginsPlaceholderView },
      { path: ':agent/:name/:version?', name: 'plugin-detail', component: PluginDetailView },
    ],
  },
  { path: SHIPPED_ROUTE_PATHS.mcp, name: 'mcp', component: McpView, meta: { hasNavigation: true } },
  {
    path: SHIPPED_ROUTE_PATHS.mcpDetail,
    name: 'mcp-detail',
    component: McpDetailView,
    meta: { hasNavigation: true },
  },
  { path: SHIPPED_ROUTE_PATHS.settings, redirect: SHIPPED_ROUTE_PATHS.settingsGeneral },
  {
    path: SHIPPED_ROUTE_PATHS.settingsGeneral,
    name: 'settings-general',
    component: SettingsGeneralView,
    meta: { hasNavigation: true },
  },
  {
    path: SHIPPED_ROUTE_PATHS.settingsAgents,
    name: 'settings-agents',
    component: SettingsAgentsView,
    meta: { hasNavigation: true },
  },
  {
    path: SHIPPED_ROUTE_PATHS.settingsAbout,
    name: 'settings-about',
    component: AboutView,
    meta: { hasNavigation: true },
  },
  {
    path: SHIPPED_ROUTE_PATHS.settingsBackups,
    name: 'settings-backups',
    component: BackupsView,
    meta: { hasNavigation: true },
  },
  { path: SHIPPED_ROUTE_PATHS.setup, name: 'setup', component: SetupView },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundView },
]

/**
 * `createWebHistory` is only honest because the renderer is served from the
 * `app://` scheme; `file://` is not a standard scheme and history routing
 * misbehaves there (ADR-0002). Tests build the same table over a memory history.
 */
export const createAppRouter = (history: RouterHistory) => createRouter({ history, routes })
