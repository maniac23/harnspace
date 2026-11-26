import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'

import DestinationView from '../shared/DestinationView.vue'
import NotFoundView from '../shared/NotFoundView.vue'
import AgentsApp from './AgentsApp.vue'
import AgentsView from './AgentsView.vue'
import './prototype.css'

/**
 * The Agents page's entry: one standalone Vite page, no main process and no
 * bridge. Unlike Skills, Plugins and MCP this screen has no selection and no
 * split: it is a list of agents, so `/agents` is its only route.
 *
 * The destinations it names are routes this page really has — the sidebar's
 * sections and Settings → Agents. The screens themselves are later prototypes;
 * a link never leaves the page.
 */
const destination = (group: string, section: string) => ({
  component: DestinationView,
  props: { backTo: '/agents', backLabel: 'Back to Agents' },
  meta: { group, section },
})

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/agents' },
    { path: '/agents', component: AgentsView },
    { path: '/dashboard', ...destination('Overview', 'Dashboard') },
    { path: '/skills', ...destination('Inventory', 'Skills') },
    { path: '/skills/:name', ...destination('Inventory', 'Skills') },
    { path: '/plugins', ...destination('Inventory', 'Plugins') },
    { path: '/plugins/:agent/:name/:version?', ...destination('Inventory', 'Plugins') },
    { path: '/mcp', ...destination('Inventory', 'MCP servers') },
    { path: '/settings', redirect: '/settings/general' },
    { path: '/settings/general', ...destination('System', 'Settings') },
    { path: '/settings/agents', ...destination('System', 'Agents') },
    { path: '/:pathMatch(.*)*', component: NotFoundView },
  ],
})

createApp(AgentsApp).use(createPinia()).use(router).mount('#app')
