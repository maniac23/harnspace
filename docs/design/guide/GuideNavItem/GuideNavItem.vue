<template>
  <a
    :href="`#${id}`"
    class="ds-interactive flex items-center rounded-row text-ink-muted hover:bg-accent-tint/60 hover:text-ink"
    :class="isCollapsed ? 'h-10 justify-center' : 'h-row-sidebar gap-2.5 px-2.5'"
  >
    <span class="grid size-4 shrink-0 place-items-center">
      <LayoutGrid :size="16" :stroke-width="1.5" aria-hidden="true" />
    </span>
    <span :class="isCollapsed ? 'sr-only' : 'truncate'">{{ label }}</span>
  </a>
</template>

<script setup lang="ts">
import { LayoutGrid } from '@lucide/vue'
import { storeToRefs } from 'pinia'

import { useSidebarStore } from '@/stores/sidebar'

/**
 * The guide's own navigation row. `SidebarItem` is a `RouterLink` and this page
 * has no routes — its sections are anchors — so the guide carries the row
 * itself rather than teaching the sidebar a second kind of destination.
 */
interface Props {
  id: string
  label: string
}

defineProps<Props>()

const { isCollapsed } = storeToRefs(useSidebarStore())
</script>
