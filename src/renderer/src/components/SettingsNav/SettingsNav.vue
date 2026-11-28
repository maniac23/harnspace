<template>
  <nav aria-label="Settings" class="ds-no-drag flex w-full items-center gap-1">
    <SidebarRestore class="mr-1" />
    <RouterLink
      v-for="item in ITEMS"
      :key="item.to"
      :to="item.to"
      class="ds-interactive rounded-row px-2.5 py-1"
      :class="
        isCurrent(item.to) ? 'bg-accent-tint text-base-medium text-ink' : 'text-base text-ink-muted hover:text-ink'
      "
      :aria-current="isCurrent(item.to) ? 'page' : undefined"
      data-testid="settings-nav-link"
      :data-section="item.section"
    >
      {{ item.label }}
    </RouterLink>
  </nav>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'

import { useCurrentPath } from '../../composables/useCurrentPath'
import { SHIPPED_ROUTE_PATHS } from '../../routes'
import SidebarRestore from '../ui/SidebarRestore/SidebarRestore.vue'

/**
 * The four Settings screens in the prototype's reading order. A shared nav
 * rather than four copies: a second spelling of the sections would be the place
 * their order and names drift apart.
 *
 * The rail's restore control leads the tab row, so a collapsed sidebar is
 * restored from the navigation it belongs to rather than below it. Every
 * Settings screen therefore opts out of `PageHeader`'s own control.
 */
const ITEMS = [
  { section: 'general', label: 'General', to: SHIPPED_ROUTE_PATHS.settingsGeneral },
  { section: 'agents', label: 'Agents', to: SHIPPED_ROUTE_PATHS.settingsAgents },
  { section: 'backups', label: 'Backups', to: SHIPPED_ROUTE_PATHS.settingsBackups },
  { section: 'about', label: 'About', to: SHIPPED_ROUTE_PATHS.settingsAbout },
] as const

const { isCurrent } = useCurrentPath({ exact: true })
</script>
