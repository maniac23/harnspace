<template>
  <div class="flex shrink-0 flex-col gap-1 border-b border-border bg-surface px-4 py-2">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span class="ds-overline">States</span>
      <slot name="states" />

      <div class="ml-auto flex items-center gap-1.5">
        <span class="ds-overline">Theme</span>
        <Button
          size="sm"
          :variant="theme === 'light' ? 'default' : 'ghost'"
          :aria-pressed="theme === 'light'"
          data-theme-set="light"
          @click="theme = 'light'"
        >
          Light
        </Button>
        <Button
          size="sm"
          :variant="theme === 'dark' ? 'default' : 'ghost'"
          :aria-pressed="theme === 'dark'"
          data-theme-set="dark"
          @click="theme = 'dark'"
        >
          Dark
        </Button>
        <span v-if="showRail" class="mx-1 h-4 w-px bg-border" aria-hidden="true" />
        <Button
          v-if="showRail"
          size="sm"
          :variant="isCollapsed ? 'secondary' : 'ghost'"
          :aria-pressed="isCollapsed"
          data-rail-toggle
          title="Collapse or restore the sidebar (⌘\)"
          @click="toggle"
        >
          Rail
        </Button>
      </div>
    </div>

    <div v-if="$slots.extras" class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span class="ds-overline">Extras</span>
      <slot name="extras" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { ref, watchEffect } from 'vue'

import Button from '@/components/ui/Button/Button.vue'

import { useSidebarStore } from '@/stores/sidebar'

/**
 * Prototype apparatus, outside the window: never part of the app. It carries
 * the states bar every section prototype shows — the canonical eight in the
 * `states` slot, this screen's own in `extras` — plus the two environment
 * toggles the review needs (theme, rail).
 *
 * The theme is a renderer concern in the app (`data-theme` on the root before
 * first paint); here it is local to the page so both palettes are one click
 * apart. The rail is the app's own store, so the shipping `Sidebar` and
 * `PageHeader` controls agree with this one; a screen with no navigation hides
 * the control rather than leaving a button that cannot do anything.
 */
interface Props {
  /** `false` on Setup: the one page with no navigation column to collapse. */
  showRail?: boolean
}

withDefaults(defineProps<Props>(), { showRail: true })

const theme = ref<'light' | 'dark'>('light')

watchEffect(() => {
  document.documentElement.dataset.theme = theme.value
})

const sidebar = useSidebarStore()
const { isCollapsed } = storeToRefs(sidebar)
const { toggle } = sidebar
</script>
