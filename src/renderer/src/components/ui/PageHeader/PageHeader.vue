<template>
  <header class="ds-drag flex items-end justify-between gap-6 pb-4">
    <div class="min-w-0">
      <nav
        v-if="$slots.breadcrumbs || (showRestore && !isContentShown)"
        class="ds-no-drag mb-2 flex items-center gap-2 text-small text-ink-subtle"
      >
        <SidebarRestore v-if="showRestore" class="mr-1" />
        <slot name="breadcrumbs" />
      </nav>
      <h1 class="text-title-1 text-ink">
        <slot name="title">{{ title }}</slot>
      </h1>
      <p v-if="$slots.description" class="mt-1 text-body text-ink-muted">
        <slot name="description" />
      </p>
    </div>
    <div v-if="$slots.actions" class="ds-no-drag flex shrink-0 items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'

import { useSidebarStore } from '../../../stores/sidebar'
import SidebarRestore from '../SidebarRestore/SidebarRestore.vue'

/**
 * The page header is the window's drag region in the shell, so its controls opt
 * out. When the sidebar is a rail, the restore toggle rides this breadcrumb
 * line, level with the traffic lights; the sidebar's own toggle is on its
 * traffic-light row only while it is open (ADR 0014). The control itself is
 * shared with screens that carry their own header instead of this one, and
 * `showRestore` lets a screen whose own header carries it opt out here so the
 * rail never gets two.
 */
interface Props {
  title?: string
  /** Screens whose own header carries the rail's restore control opt out here. */
  showRestore?: boolean
}

withDefaults(defineProps<Props>(), { title: '', showRestore: true })

const sidebar = useSidebarStore()
const { isContentShown } = storeToRefs(sidebar)
</script>
