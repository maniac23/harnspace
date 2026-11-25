<template>
  <div class="flex items-center gap-2.5" :class="isCollapsed ? 'justify-center' : 'px-1.5'">
    <div class="grid size-9 shrink-0 place-items-center rounded-row bg-ink text-canvas">
      <slot />
    </div>
    <span class="truncate text-base-medium text-ink" :class="isCollapsed ? 'sr-only' : ''">{{ name }}</span>
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'

import { useSidebarStore } from '../../../stores/sidebar'

interface Props {
  name: string
}

defineProps<Props>()

const { isCollapsed } = storeToRefs(useSidebarStore())
</script>
