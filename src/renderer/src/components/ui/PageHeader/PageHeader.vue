<template>
  <header class="flex items-end justify-between gap-6 pb-4">
    <div class="min-w-0">
      <nav v-if="isCollapsed || $slots.breadcrumbs" class="mb-2 flex items-center gap-2 text-small text-ink-subtle">
        <button
          v-if="isCollapsed"
          type="button"
          class="ds-interactive mr-1 grid size-8 place-items-center rounded-row text-ink-muted hover:bg-accent-tint hover:text-ink [-webkit-app-region:no-drag]"
          aria-label="Show sidebar"
          title="Show sidebar — ⌘\"
          @click="toggle"
        >
          <PanelLeft :size="16" :stroke-width="1.5" aria-hidden="true" />
        </button>
        <slot name="breadcrumbs" />
      </nav>
      <h1 class="text-title-1 text-ink">
        <slot name="title">{{ title }}</slot>
      </h1>
      <p v-if="$slots.description" class="mt-1 text-body text-ink-muted">
        <slot name="description" />
      </p>
    </div>
    <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>

<script setup lang="ts">
import { PanelLeft } from '@lucide/vue'
import { storeToRefs } from 'pinia'

import { useSidebarStore } from '../../../stores/sidebar'

/**
 * The page header is the window's drag region in the shell, so its controls opt
 * out. When the sidebar is a rail, the restore toggle rides this breadcrumb
 * line, level with the traffic lights; the sidebar's own toggle is on its
 * traffic-light row only while it is open (ADR 0014).
 */
interface Props {
  title?: string
}

withDefaults(defineProps<Props>(), { title: '' })

const sidebar = useSidebarStore()
const { isCollapsed } = storeToRefs(sidebar)
const { toggle } = sidebar
</script>
