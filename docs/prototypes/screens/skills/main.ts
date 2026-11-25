import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'

import DestinationView from '../shared/DestinationView.vue'
import NotFoundView from '../shared/NotFoundView.vue'
import SkillDetailPane from './SkillDetailPane.vue'
import SkillsApp from './SkillsApp.vue'
import SkillsView from './SkillsView.vue'
import './prototype.css'

/**
 * The Skills page's entry: one standalone Vite page, no main process and no
 * bridge. The route is the selection — `/skills` with no name is the
 * placeholder, `/skills/:name` is a skill — and the detail is a child of the
 * split so the list stays mounted while a row is chosen.
 *
 * The destinations the screen names are routes this page really has: the five
 * sidebar sections and the Settings panes. The screens themselves are later
 * prototypes; a link never leaves the page.
 */
const destination = (group: string, section: string) => ({
  component: DestinationView,
  props: { backTo: '/skills', backLabel: 'Back to Skills' },
  meta: { group, section },
})

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/skills' },
    {
      path: '/skills',
      component: SkillsView,
      children: [
        { path: '', name: 'skills', component: SkillDetailPane },
        { path: ':name', name: 'skill', component: SkillDetailPane },
      ],
    },
    { path: '/dashboard', ...destination('Overview', 'Dashboard') },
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

createApp(SkillsApp).use(createPinia()).use(router).mount('#app')
