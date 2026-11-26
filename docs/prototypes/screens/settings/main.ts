import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'

import DestinationView from '../shared/DestinationView.vue'
import NotFoundView from '../shared/NotFoundView.vue'
import SettingsApp from './SettingsApp.vue'
import SettingsView from './SettingsView.vue'
import './prototype.css'

/**
 * The Settings page's entry: one standalone Vite page, no main process and no
 * bridge. The four sections stack on one page, and each `/settings/...` path
 * renders the same page so the app's existing links land somewhere real.
 *
 * The destinations it names are routes this page really has — the sidebar's
 * sections. A link never leaves the page; Run setup again is the one link to a
 * sibling prototype, and it goes to Setup's own page.
 */
const destination = (group: string, section: string) => ({
  component: DestinationView,
  props: { backTo: '/settings', backLabel: 'Back to Settings' },
  meta: { group, section },
})

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/settings' },
    { path: '/settings', redirect: '/settings/general' },
    { path: '/settings/general', component: SettingsView },
    { path: '/settings/backups', component: SettingsView },
    { path: '/settings/agents', component: SettingsView },
    { path: '/settings/about', component: SettingsView },
    { path: '/dashboard', ...destination('Overview', 'Dashboard') },
    { path: '/skills', ...destination('Inventory', 'Skills') },
    { path: '/skills/:name', ...destination('Inventory', 'Skills') },
    { path: '/plugins', ...destination('Inventory', 'Plugins') },
    { path: '/mcp', ...destination('Inventory', 'MCP servers') },
    { path: '/agents', ...destination('Inventory', 'Agents') },
    { path: '/:pathMatch(.*)*', component: NotFoundView },
  ],
})

createApp(SettingsApp).use(createPinia()).use(router).mount('#app')
