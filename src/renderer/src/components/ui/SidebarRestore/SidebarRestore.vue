<template>
  <button
    v-if="!isContentShown"
    type="button"
    class="ds-interactive ds-no-drag grid size-8 shrink-0 place-items-center rounded-row text-ink-muted hover:bg-accent-tint hover:text-ink"
    aria-label="Show sidebar"
    title="Show sidebar — ⌘\"
    @click="toggle"
  >
    <SidebarToggleIcon is-collapsed />
  </button>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'

import { useSidebarStore } from '../../../stores/sidebar'
import SidebarToggleIcon from '../SidebarToggleIcon/SidebarToggleIcon.vue'

/**
 * The rail's restore control, and only that: it renders while the sidebar is a
 * rail and disappears once it is open, because the open column carries its own
 * hide control on the traffic-light row (ADR 0014). Visibility follows the
 * store's `isContentShown`, the layout half of the travel, so the control turns
 * over at the collapse's midpoint exactly as `PageHeader` always has.
 * `PageHeader`, a screen's own header and Settings' tab row share this control,
 * so none owns a second copy of the button's markup or its store wiring.
 */
const sidebar = useSidebarStore()
const { isContentShown } = storeToRefs(sidebar)
const { toggle } = sidebar
</script>
