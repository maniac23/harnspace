<template>
  <nav aria-label="Settings" class="flex items-center gap-(--ah-space-4)">
    <RouterLink
      v-for="item in ITEMS"
      :key="item.to"
      :to="item.to"
      class="text-small"
      :class="isCurrent(item.to) ? 'font-medium text-text' : 'text-text-muted hover:text-text'"
      :aria-current="isCurrent(item.to) ? 'page' : undefined"
      data-testid="settings-nav-link"
      :data-section="item.section"
    >
      {{ item.label }}
    </RouterLink>
    <RouterLink
      :to="SHIPPED_ROUTE_PATHS.dashboard"
      class="text-small text-text-muted hover:text-text"
      data-testid="settings-dashboard-link"
    >
      Dashboard
    </RouterLink>
  </nav>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'

import { useCurrentPath } from '../../composables/useCurrentPath'
import { SHIPPED_ROUTE_PATHS } from '../../routes'

/**
 * The four Settings screens, in the route table's order. A shared nav rather
 * than four copies: the section names and paths are `renderer-host.md`'s, and a
 * second spelling would be the place they drift apart.
 */
const ITEMS = [
  { section: 'general', label: 'General', to: SHIPPED_ROUTE_PATHS.settingsGeneral },
  { section: 'backups', label: 'Backups', to: SHIPPED_ROUTE_PATHS.settingsBackups },
  { section: 'agents', label: 'Agents', to: SHIPPED_ROUTE_PATHS.settingsAgents },
  { section: 'about', label: 'About', to: SHIPPED_ROUTE_PATHS.settingsAbout },
] as const

const { isCurrent } = useCurrentPath({ exact: true })
</script>
