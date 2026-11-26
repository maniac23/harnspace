import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'

import DestinationView from '../shared/DestinationView.vue'
import NotFoundView from '../shared/NotFoundView.vue'
import McpApp from './McpApp.vue'
import McpDetailView from './McpDetailView.vue'
import McpView from './McpView.vue'
import './prototype.css'

/**
 * The MCP page's entry: one standalone Vite page, no main process and no
 * bridge. The route is the selection — `/mcp` is the table, `/mcp/:name` is one
 * name's drill-down — so a row is addressable and the attention list's links
 * have somewhere real to land.
 *
 * The destinations the screen names are routes this page really has: the
 * sidebar's sections and Settings → Agents. Those screens are later
 * prototypes; a link never leaves the page.
 */
const destination = (group: string, section: string) => ({
  component: DestinationView,
  props: { backTo: '/mcp', backLabel: 'Back to MCP servers' },
  meta: { group, section },
})

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/mcp' },
    { path: '/mcp', name: 'mcp', component: McpView },
    { path: '/mcp/:name', name: 'mcp-detail', component: McpDetailView },
    { path: '/dashboard', ...destination('Overview', 'Dashboard') },
    { path: '/skills', ...destination('Inventory', 'Skills') },
    { path: '/skills/:name', ...destination('Inventory', 'Skills') },
    { path: '/plugins', ...destination('Inventory', 'Plugins') },
    { path: '/agents', ...destination('Inventory', 'Agents') },
    { path: '/settings', redirect: '/settings/general' },
    { path: '/settings/general', ...destination('System', 'Settings') },
    { path: '/settings/agents', ...destination('System', 'Agents') },
    { path: '/:pathMatch(.*)*', component: NotFoundView },
  ],
})

createApp(McpApp).use(createPinia()).use(router).mount('#app')
