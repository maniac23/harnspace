import { createRouter, createWebHistory } from 'vue-router'

import DashboardView from './views/DashboardView.vue'
import NotFoundView from './views/NotFoundView.vue'
import SkillsView from './views/SkillsView.vue'

/**
 * `createWebHistory` is only honest because the renderer is served from the
 * `app://` scheme; `file://` is not a standard scheme and history routing
 * misbehaves there (ADR-0002).
 *
 * The route table is the one in `docs/architecture/renderer-host.md`. Screens
 * that do not exist yet land on NotFound rather than redirecting: a stale link
 * should leave evidence, not erase it.
 */
export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/dashboard' },
    { path: '/dashboard', name: 'dashboard', component: DashboardView },
    { path: '/skills', name: 'skills', component: SkillsView },
    { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundView },
  ],
})
