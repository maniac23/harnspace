<template>
  <div class="pb-3">
    <p class="ds-overline pb-1.5" :class="isCollapsed ? 'sr-only' : 'px-2.5'">{{ label }}</p>
    <div class="flex flex-col gap-0.5">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'

import { useSidebarStore } from '../../../stores/sidebar'

interface Props {
  label: string
}

defineProps<Props>()

const { isCollapsed } = storeToRefs(useSidebarStore())
</script>
