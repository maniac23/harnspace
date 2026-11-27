<template>
  <a
    :href="`#${id}`"
    class="ds-interactive flex items-center rounded-row text-ink-muted hover:text-ink"
    :class="isContentShown ? 'h-row-sidebar gap-2.5 px-2.5' : 'h-10 justify-center'"
    data-highlight-row
  >
    <span class="grid size-4 shrink-0 place-items-center">
      <LayoutGrid :size="16" :stroke-width="1.5" aria-hidden="true" />
    </span>
    <span
      class="min-w-0 whitespace-nowrap"
      :class="[
        isContentShown ? (isLabelTruncated ? 'truncate' : 'overflow-hidden') : 'sr-only',
        isLabelPainted ? 'opacity-100' : 'opacity-0',
        'ds-sidebar-fade',
      ]"
    >
      {{ label }}
    </span>
  </a>
</template>

<script setup lang="ts">
import { LayoutGrid } from '@lucide/vue'
import { storeToRefs } from 'pinia'

import { useSidebarStore } from '@/stores/sidebar'

/**
 * The guide's own navigation row. `SidebarItem` is a `RouterLink` and this page
 * has no routes — its sections are anchors — so the guide carries the row
 * itself rather than teaching the sidebar a second kind of destination. It
 * keeps the row's motion contract: it hands the shared surface its position and
 * stages its label with the shipping store.
 */
interface Props {
  id: string
  label: string
}

defineProps<Props>()

const { isContentShown, isLabelPainted, isLabelTruncated } = storeToRefs(useSidebarStore())
</script>
