<template>
  <aside
    class="ds-sidebar-shell flex shrink-0 flex-col border-r border-border"
    :class="isCollapsed ? 'w-rail pt-rail-top' : 'w-sidebar pt-0'"
  >
    <div
      class="ds-sidebar-fade flex shrink-0 items-center justify-end px-4"
      :class="[
        isContentShown ? 'h-12 visible' : 'h-0 invisible overflow-hidden',
        isLabelPainted ? 'opacity-100' : 'opacity-0',
      ]"
      :aria-hidden="isContentShown ? undefined : 'true'"
    >
      <slot name="head-action">
        <button
          type="button"
          class="ds-interactive grid size-8 place-items-center rounded-row text-ink-muted hover:bg-accent-tint hover:text-ink"
          aria-label="Hide sidebar"
          title="Hide sidebar — ⌘\"
          @click="toggle"
        >
          <SidebarToggleIcon :is-collapsed="!isLabelPainted" />
        </button>
      </slot>
    </div>

    <div :class="isContentShown ? 'px-3' : 'px-2'">
      <slot name="brand" />
      <div
        v-if="$slots.search"
        class="ds-sidebar-fade"
        :class="[
          isContentShown ? 'mt-3 h-auto visible' : 'mt-0 h-0 invisible overflow-hidden',
          isLabelPainted ? 'opacity-100' : 'opacity-0',
        ]"
        :aria-hidden="isContentShown ? undefined : 'true'"
      >
        <slot name="search" />
      </div>
    </div>

    <nav class="mt-4 min-h-0 flex-1 overflow-y-auto pb-3" :class="isContentShown ? 'px-3' : 'px-2'">
      <div
        class="relative isolate"
        @pointerenter="handlePointerMove"
        @pointermove="handlePointerMove"
        @pointerleave="clearHighlight"
      >
        <div
          ref="surface"
          class="pointer-events-none absolute inset-x-0 top-0 -z-10 rounded-row bg-accent-tint/60 ds-sidebar-highlight"
          :class="isLit ? 'opacity-100' : 'opacity-0'"
          aria-hidden="true"
        />
        <slot />
      </div>
    </nav>

    <div v-if="$slots.footer" class="border-t border-border px-3 py-3">
      <slot name="footer" />
    </div>
  </aside>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { onMounted, onUnmounted, watch } from 'vue'

import { useSidebarHighlight } from '../../../composables/useSidebarHighlight'
import { isSidebarRailShortcut, useSidebarStore } from '../../../stores/sidebar'
import SidebarToggleIcon from '../SidebarToggleIcon/SidebarToggleIcon.vue'

/**
 * The navigation column at two widths: 280 open, an 80px rail when collapsed.
 * 280 is the design system's width; 80 is this app's, because the native
 * traffic lights span x16–68 and a 64px rail would put the icons underneath
 * them (ADR 0014). The rail reserves 44px above its first row for the lights.
 *
 * The width and that top reserve travel on the shell's curve, the one layout
 * exception in `DESIGN.md`. Labels and the parts the rail removes fade over the
 * first half of a collapse and back over the last half of an expand, so they
 * leave and arrive while invisible rather than snapping a truncated word. Rows
 * share one hover surface, which fades out while the column changes height.
 *
 * The open column's toggle rides the traffic-light row through `head-action`
 * with a default when the shell supplies none. Collapsed, the control lives on
 * the page header's breadcrumb line; ⌘\ works from either state.
 */
const sidebar = useSidebarStore()
const { isCollapsed, isContentShown, isLabelPainted, isMoving } = storeToRefs(sidebar)
const { toggle } = sidebar

const { isLit, surface, handlePointerMove, clear: clearHighlight } = useSidebarHighlight()

watch(isMoving, (isNowMoving) => {
  if (isNowMoving) clearHighlight()
})

const onKeydown = (event: KeyboardEvent): void => {
  if (!isSidebarRailShortcut(event)) return
  event.preventDefault()
  toggle()
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>
