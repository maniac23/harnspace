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
const destination = (group: string, section: string) => ({
  component: DestinationView,
  props: { backTo: '/dashboard', backLabel: 'Back to Dashboard' },
  meta: { group, section },
})

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/dashboard' },
    { path: '/dashboard', component: DashboardView },
    { path: '/skills', ...destination('Inventory', 'Skills') },
    { path: '/skills/:name', ...destination('Inventory', 'Skills') },
    { path: '/plugins', ...destination('Inventory', 'Plugins') },
    { path: '/mcp', ...destination('Inventory', 'MCP servers') },
    { path: '/mcp/:name', ...destination('Inventory', 'MCP servers') },
    { path: '/agents', ...destination('Inventory', 'Agents') },
    { path: '/settings', redirect: '/settings/general' },
    { path: '/settings/general', ...destination('System', 'Settings') },
    { path: '/settings/backups', ...destination('System', 'Backups') },
    { path: '/settings/agents', ...destination('System', 'Agents') },
    { path: '/:pathMatch(.*)*', component: NotFoundView },
  ],
})

createApp(DashboardApp).use(createPinia()).use(router).mount('#app')
