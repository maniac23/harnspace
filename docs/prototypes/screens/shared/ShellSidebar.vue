<template>
  <Sidebar>
    <template #brand>
      <SidebarBrand name="Agent Hub">
        <Waypoints :size="16" :stroke-width="1.5" aria-hidden="true" />
      </SidebarBrand>
    </template>

    <template #search>
      <SearchField v-model="query" placeholder="Search" shortcut="⌘K" />
    </template>

    <SidebarGroup label="Overview">
      <SidebarItem to="/dashboard">
        <template #icon><LayoutGrid :size="16" :stroke-width="1.5" aria-hidden="true" /></template>
        Dashboard
      </SidebarItem>
    </SidebarGroup>

    <SidebarGroup label="Inventory">
      <SidebarItem to="/skills">
        <template #icon><FileText :size="16" :stroke-width="1.5" aria-hidden="true" /></template>
        Skills
      </SidebarItem>
      <SidebarItem to="/plugins">
        <template #icon><Box :size="16" :stroke-width="1.5" aria-hidden="true" /></template>
        Plugins
      </SidebarItem>
      <SidebarItem to="/mcp">
        <template #icon><Network :size="16" :stroke-width="1.5" aria-hidden="true" /></template>
        MCP servers
      </SidebarItem>
      <SidebarItem to="/agents">
        <template #icon><Bot :size="16" :stroke-width="1.5" aria-hidden="true" /></template>
        Agents
      </SidebarItem>
    </SidebarGroup>

    <SidebarGroup label="System">
      <SidebarItem to="/settings">
        <template #icon><SlidersHorizontal :size="16" :stroke-width="1.5" aria-hidden="true" /></template>
        Settings
      </SidebarItem>
    </SidebarGroup>

    <template #footer>
      <div class="flex flex-col gap-1" :class="isContentShown ? '' : 'items-center'">
        <p
          class="ds-sidebar-fade px-1 pt-0.5 pb-2 text-small text-ink-subtle"
          :class="[isContentShown ? '' : 'sr-only', isLabelPainted ? 'opacity-100' : 'opacity-0']"
        >
          {{ freshness }}
        </p>
        <Button
          variant="secondary"
          :class="isContentShown ? 'w-full' : 'size-8 justify-center px-0'"
          :title="RESCAN_TITLE"
        >
          <RefreshCw :stroke-width="1.5" aria-hidden="true" />
          <span
            class="ds-sidebar-fade"
            :class="[isContentShown ? '' : 'sr-only', isLabelPainted ? 'opacity-100' : 'opacity-0']"
          >
            Rescan
          </span>
        </Button>
      </div>
    </template>
  </Sidebar>
</template>

<script setup lang="ts">
import { Bot, Box, FileText, LayoutGrid, Network, RefreshCw, SlidersHorizontal, Waypoints } from '@lucide/vue'
import { storeToRefs } from 'pinia'
import { ref } from 'vue'

import Button from '@/components/ui/Button/Button.vue'
import SearchField from '@/components/ui/SearchField/SearchField.vue'
import Sidebar from '@/components/ui/Sidebar/Sidebar.vue'
import SidebarBrand from '@/components/ui/SidebarBrand/SidebarBrand.vue'
import SidebarGroup from '@/components/ui/SidebarGroup/SidebarGroup.vue'
import SidebarItem from '@/components/ui/SidebarItem/SidebarItem.vue'
import { useSidebarStore } from '@/stores/sidebar'

import { RESCAN_TITLE } from './no-ops'

/**
 * The shell's navigation column, composed from the shipping `Sidebar` and its
 * rows, and cut to ADR 0014: brand, search, three groups, and the footer that
 * carries scan freshness and `Rescan` (a toolbar no longer exists to hold it).
 *
 * The rail's 44px top reserve and the open column's 48px row are the traffic
 * lights' geometry; this page cannot draw the window server's buttons, so the
 * lights themselves belong to the chrome prototype.
 *
 * In the rail the footer's label is painted out but stays in the accessibility
 * tree, like the row labels: `Rescan` becomes the 32px circular icon control
 * the chrome prototype settled. The shipping `Sidebar` has no rail treatment
 * for footer content yet, and that is a recorded gap rather than a new
 * expression. The footer stages its fade with the same store values as a row.
 */
interface Props {
  freshness: string
}

defineProps<Props>()

const query = ref('')
const { isContentShown, isLabelPainted } = storeToRefs(useSidebarStore())
</script>
