<template>
  <aside
    class="flex shrink-0 flex-col border-r border-border"
    :class="isCollapsed ? 'w-rail pt-rail-top' : 'w-sidebar'"
  >
    <div v-if="!isCollapsed" class="flex h-12 items-center justify-end px-4">
      <slot name="head-action">
        <button
          type="button"
          class="ds-interactive grid size-8 place-items-center rounded-row text-ink-muted hover:bg-accent-tint hover:text-ink"
          aria-label="Hide sidebar"
          title="Hide sidebar — ⌘\"
          @click="toggle"
        >
          <PanelLeft :size="16" :stroke-width="1.5" aria-hidden="true" />
        </button>
      </slot>
    </div>

    <div :class="isCollapsed ? 'px-2' : 'px-3'">
      <slot name="brand" />
      <div v-if="$slots.search && !isCollapsed" class="mt-3">
        <slot name="search" />
      </div>
    </div>

    <nav class="mt-4 min-h-0 flex-1 overflow-y-auto pb-3" :class="isCollapsed ? 'px-2' : 'px-3'">
      <slot />
    </nav>

    <div v-if="$slots.footer" class="border-t border-border px-3 py-3">
      <slot name="footer" />
    </div>
  </aside>
</template>

<script setup lang="ts">
import { PanelLeft } from '@lucide/vue'
import { storeToRefs } from 'pinia'
import { onMounted, onUnmounted } from 'vue'

import { isSidebarRailShortcut, useSidebarStore } from '../../../stores/sidebar'

/**
 * The navigation column at two widths: 280 open, an 80px rail when collapsed.
 * 280 is the design system's width; 80 is this app's, because the native
 * traffic lights span x16–68 and a 64px rail would put the icons underneath
 * them (ADR 0014). The rail reserves 44px above its first row for the lights.
 *
 * The open column's toggle rides the traffic-light row through `head-action`
 * with a default when the shell supplies none. Collapsed, the control lives on
 * the page header's breadcrumb line; ⌘\ works from either state.
 */
const sidebar = useSidebarStore()
const { isCollapsed } = storeToRefs(sidebar)
const { toggle } = sidebar

const onKeydown = (event: KeyboardEvent): void => {
  if (!isSidebarRailShortcut(event)) return
  event.preventDefault()
  toggle()
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>
