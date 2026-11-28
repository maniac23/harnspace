<template>
  <nav
    aria-label="Sections"
    class="flex w-sidebar shrink-0 flex-col border-r border-border px-1.5 pt-toolbar pb-1.5"
    data-testid="app-sidebar"
  >
    <RowHighlight class="flex flex-col gap-0.5" surface-class="rounded-control">
      <RouterLink
        v-for="item in ITEMS"
        :key="item.section"
        :to="item.to"
        class="flex h-row-sidebar items-center rounded-control px-1.5 text-base transition-colors"
        :class="isCurrent(item.to) ? 'bg-accent-tint text-ink' : 'text-ink'"
        :aria-current="isCurrent(item.to) ? 'page' : undefined"
        data-highlight-row
        data-testid="app-sidebar-link"
        :data-section="item.section"
      >
        {{ item.label }}
      </RouterLink>
    </RowHighlight>
  </nav>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'

import { useCurrentPath } from '../../composables/useCurrentPath'
import { SHIPPED_ROUTE_PATHS } from '../../routes'
import RowHighlight from '../ui/RowHighlight/RowHighlight.vue'

/**
 * The one navigation column, rendered by `App.vue` outside the routed view so
 * it survives a detail selection. Order, labels and paths are the route
 * table's; a section stays current for its children (`/skills/:name`,
 * `/mcp/:name`, every Settings pane). The column paints no background of its
 * own — the window's vibrancy is what shows through
 * (`docs/design/DESIGN.md`, Themes, window and glass).
 */
const ITEMS = [
  { section: 'dashboard', label: 'Dashboard', to: SHIPPED_ROUTE_PATHS.dashboard },
  { section: 'skills', label: 'Skills', to: SHIPPED_ROUTE_PATHS.skills },
  { section: 'plugins', label: 'Plugins', to: SHIPPED_ROUTE_PATHS.plugins },
  { section: 'mcp', label: 'MCP servers', to: SHIPPED_ROUTE_PATHS.mcp },
  { section: 'agents', label: 'Agents', to: SHIPPED_ROUTE_PATHS.agents },
  { section: 'settings', label: 'Settings', to: SHIPPED_ROUTE_PATHS.settings },
] as const

const { isCurrent } = useCurrentPath()
</script>
