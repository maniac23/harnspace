import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'

import DestinationView from '../shared/DestinationView.vue'
import NotFoundView from '../shared/NotFoundView.vue'
import PluginsApp from './PluginsApp.vue'
import PluginsView from './PluginsView.vue'
import './prototype.css'

/**
 * The Plugins page's entry: one standalone Vite page, no main process and no
 * bridge. There is no plugin detail route — the scope gives plugins no
 * drill-down — so `/plugins` is the whole screen and the Dashboard's
 * `?agent=&source=` lands on a group, never on a row.
 *
 * The destinations the screen names are routes this page really has: the
 * sidebar's sections and Settings → Agents. The screens themselves are later
 * prototypes; a link never leaves the page.
 */
const destination = (group: string, section: string) => ({
  component: DestinationView,
  props: { backTo: '/plugins', backLabel: 'Back to Plugins' },
  meta: { group, section },
})

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/plugins' },
    { path: '/plugins', component: PluginsView },
    { path: '/dashboard', ...destination('Overview', 'Dashboard') },
    { path: '/skills', ...destination('Inventory', 'Skills') },
    { path: '/skills/:name', ...destination('Inventory', 'Skills') },
    { path: '/mcp', ...destination('Inventory', 'MCP servers') },
    { path: '/agents', ...destination('Inventory', 'Agents') },
    { path: '/settings', redirect: '/settings/general' },
    { path: '/settings/general', ...destination('System', 'Settings') },
    { path: '/settings/agents', ...destination('System', 'Agents') },
    { path: '/:pathMatch(.*)*', component: NotFoundView },
  ],
})

createApp(PluginsApp).use(createPinia()).use(router).mount('#app')
