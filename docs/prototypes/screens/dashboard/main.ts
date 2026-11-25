import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'

import DestinationView from '../shared/DestinationView.vue'
import NotFoundView from '../shared/NotFoundView.vue'
import DashboardApp from './DashboardApp.vue'
import DashboardView from './DashboardView.vue'
import './prototype.css'

/**
 * The Dashboard page's entry: one standalone Vite page, no main process and no
 * bridge. Hash history so a reviewer can press Back after following a row, and
 * so the address bar names the destination the row linked to.
 *
 * The stub destinations are the ones the screen's copy names — skill detail,
 * MCP drill-down, the plugin group, the three Settings panes and Settings →
 * Backups — plus the sidebar's sections. Each is a route this page really has,
 * which is what makes an attention row's link honest; the screens themselves
 * are later prototypes.
 */
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/dashboard' },
    { path: '/dashboard', component: DashboardView },
    { path: '/skills', component: DestinationView, meta: { group: 'Inventory', section: 'Skills' } },
    { path: '/skills/:name', component: DestinationView, meta: { group: 'Inventory', section: 'Skills' } },
    { path: '/plugins', component: DestinationView, meta: { group: 'Inventory', section: 'Plugins' } },
    { path: '/mcp', component: DestinationView, meta: { group: 'Inventory', section: 'MCP servers' } },
    { path: '/mcp/:name', component: DestinationView, meta: { group: 'Inventory', section: 'MCP servers' } },
    { path: '/agents', component: DestinationView, meta: { group: 'Inventory', section: 'Agents' } },
    { path: '/settings', redirect: '/settings/general' },
    { path: '/settings/general', component: DestinationView, meta: { group: 'System', section: 'Settings' } },
    { path: '/settings/backups', component: DestinationView, meta: { group: 'System', section: 'Backups' } },
    { path: '/settings/agents', component: DestinationView, meta: { group: 'System', section: 'Agents' } },
    { path: '/:pathMatch(.*)*', component: NotFoundView },
  ],
})

createApp(DashboardApp).use(createPinia()).use(router).mount('#app')
