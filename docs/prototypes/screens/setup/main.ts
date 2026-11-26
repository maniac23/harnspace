import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'

import DestinationView from '../shared/DestinationView.vue'
import NotFoundView from '../shared/NotFoundView.vue'
import SetupApp from './SetupApp.vue'
import SetupView from './SetupView.vue'
import './prototype.css'

/**
 * The Setup page's entry: one standalone Vite page, no main process and no
 * bridge. Setup is the one screen besides NotFound that has no navigation, so
 * this router registers the sequence and the places its actions land, and no
 * sidebar destinations of its own.
 */
const destination = (group: string, section: string) => ({
  component: DestinationView,
  props: { backTo: '/setup/4', backLabel: 'Back to Setup' },
  meta: { group, section },
})

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/setup/1' },
    { path: '/setup/:step', component: SetupView },
    { path: '/dashboard', ...destination('Overview', 'Dashboard') },
    { path: '/settings', redirect: '/settings/general' },
    { path: '/settings/general', ...destination('System', 'Settings') },
    { path: '/settings/agents', ...destination('System', 'Agents') },
    {
      path: '/settings/about',
      component: DestinationView,
      props: { backTo: '/setup/1?restart=1', backLabel: 'Run setup again' },
      meta: { group: 'System', section: 'About' },
    },
    {
      path: '/:pathMatch(.*)*',
      component: NotFoundView,
      props: { backTo: '/setup/1', backLabel: 'Back to Setup' },
    },
  ],
})

createApp(SetupApp).use(createPinia()).use(router).mount('#app')
