<template>
  <Sidebar nav-label="Sections" data-testid="app-sidebar">
    <template #brand>
      <SidebarBrand name="Harnspace" is-bare>
        <AppLogo data-testid="app-logo" />
      </SidebarBrand>
    </template>

    <template #search>
      <button
        type="button"
        class="ds-interactive flex h-control-xl w-full items-center gap-2 rounded-row border border-input bg-transparent px-2.5 text-left text-base text-ink-subtle hover:border-border-strong"
        aria-label="Search"
        title="Search — ⌘K"
        data-testid="app-sidebar-search"
        @click="palette.open()"
      >
        <Search :size="16" :stroke-width="1.5" aria-hidden="true" />
        <span>Search</span>
        <kbd class="ml-auto rounded-control border border-border bg-surface px-1.5 text-caption text-ink-subtle">
          ⌘K
        </kbd>
      </button>
    </template>

    <SidebarGroup
      v-for="group in GROUPS"
      :key="group.label"
      :label="group.label"
      :data-group="group.label"
      data-testid="app-sidebar-group"
    >
      <SidebarItem
        v-for="item in group.items"
        :key="item.section"
        :to="item.to"
        data-testid="app-sidebar-link"
        :data-section="item.section"
      >
        <template #icon>
          <component :is="item.icon" :size="16" :stroke-width="1.5" aria-hidden="true" />
        </template>
        {{ item.label }}
      </SidebarItem>
    </SidebarGroup>

    <template #footer>
      <SidebarFooter
        :status="freshness"
        action-label="Rescan"
        action-title="Rescan"
        data-testid="app-sidebar-footer"
        @action="rescan"
      >
        <template #icon>
          <RefreshCw :size="16" :stroke-width="1.5" aria-hidden="true" />
        </template>
      </SidebarFooter>
    </template>
  </Sidebar>
</template>

<script setup lang="ts">
import { Bot, Box, FileText, LayoutGrid, Network, RefreshCw, Search, SlidersHorizontal } from '@lucide/vue'
import type { Component } from 'vue'

import { useScanFreshness } from '../../composables/useScanFreshness'
import { SHIPPED_ROUTE_PATHS } from '../../routes'
import { useAppStateStore } from '../../stores/app-state'
import { useCommandPaletteStore } from '../../stores/command-palette'
import AppLogo from '../AppLogo/AppLogo.vue'
import Sidebar from '../ui/Sidebar/Sidebar.vue'
import SidebarBrand from '../ui/SidebarBrand/SidebarBrand.vue'
import SidebarFooter from '../ui/SidebarFooter/SidebarFooter.vue'
import SidebarGroup from '../ui/SidebarGroup/SidebarGroup.vue'
import SidebarItem from '../ui/SidebarItem/SidebarItem.vue'

/**
 * The one navigation column, rendered by `App.vue` outside the routed view so
 * it survives a detail selection. Its six destinations are the route table's,
 * grouped by what the user is looking for; a section stays current for its
 * children (`/skills/:name`, `/mcp/:name`, every Settings pane). The column
 * paints no background of its own — the window's vibrancy is what shows through
 * (`docs/design/DESIGN.md`, Themes, window and glass).
 *
 * The search row opens the shell's one command palette; ⌘K is the same palette
 * from anywhere else. Both go through `useCommandPaletteStore`, so there is one
 * open state and one global listener.
 */
interface NavigationItem {
  readonly section: NavigationSection
  readonly label: string
  readonly to: (typeof SHIPPED_ROUTE_PATHS)[NavigationSection]
  readonly icon: Component
}

type NavigationSection = 'dashboard' | 'skills' | 'plugins' | 'mcp' | 'agents' | 'settings'

interface NavigationGroup {
  readonly label: string
  readonly items: readonly NavigationItem[]
}

const GROUPS: readonly NavigationGroup[] = [
  {
    label: 'Overview',
    items: [{ section: 'dashboard', label: 'Dashboard', to: SHIPPED_ROUTE_PATHS.dashboard, icon: LayoutGrid }],
  },
  {
    label: 'Inventory',
    items: [
      { section: 'skills', label: 'Skills', to: SHIPPED_ROUTE_PATHS.skills, icon: FileText },
      { section: 'plugins', label: 'Plugins', to: SHIPPED_ROUTE_PATHS.plugins, icon: Box },
      { section: 'mcp', label: 'MCP servers', to: SHIPPED_ROUTE_PATHS.mcp, icon: Network },
      { section: 'agents', label: 'Agents', to: SHIPPED_ROUTE_PATHS.agents, icon: Bot },
    ],
  },
  {
    label: 'System',
    items: [{ section: 'settings', label: 'Settings', to: SHIPPED_ROUTE_PATHS.settings, icon: SlidersHorizontal }],
  },
]

const palette = useCommandPaletteStore()
const freshness = useScanFreshness()
const { startScan } = useAppStateStore()

const rescan = (): void => {
  void startScan()
}
</script>
