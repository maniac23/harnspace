import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'

import DestinationView from '../shared/DestinationView.vue'
import NotFoundView from '../shared/NotFoundView.vue'
import PluginDetailPane from './PluginDetailPane.vue'
import PluginsApp from './PluginsApp.vue'
import PluginsView from './PluginsView.vue'
import './prototype.css'

/**
 * The Plugins page's entry: one standalone Vite page, no main process and no
 * bridge. The route is the selection — `/plugins` with no plugin is the
 * placeholder, `/plugins/:agent/:name/:version?` is one plugin — and the detail
 * is a child of the split so the list stays mounted while a row is chosen.
 *
 * `:agent` and `:version` exist because one plugin name can appear under more
 * than one agent, and a cache can hold two versions of the same bundle. The
 * shipping docs give plugins no drill-down route; this prototype draws one so
 * the split can be judged, and that is recorded as a docs conflict.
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
    {
      path: '/plugins',
      component: PluginsView,
      children: [
        { path: '', name: 'plugins', component: PluginDetailPane },
        { path: ':agent/:name/:version?', name: 'plugin', component: PluginDetailPane },
      ],
    },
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
