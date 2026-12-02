<template>
  <div class="flex items-center" :class="isContentShown ? 'gap-2.5 px-1.5' : 'justify-center'">
    <div class="grid size-9 shrink-0 place-items-center" :class="isBare ? '' : 'rounded-row bg-ink text-canvas'">
      <slot />
    </div>
    <span
      class="min-w-0 whitespace-nowrap text-base-medium text-ink"
      :class="[
        isContentShown ? (isLabelTruncated ? 'truncate' : 'overflow-hidden') : 'sr-only',
        isLabelPainted ? 'opacity-100' : 'opacity-0',
        'ds-sidebar-fade',
      ]"
    >
      {{ name }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'

import { useSidebarStore } from '../../../stores/sidebar'

interface Props {
  name: string
  /** The shell supplies a mark that carries its own plate; the tile wraps a glyph. */
  isBare?: boolean
}

withDefaults(defineProps<Props>(), { isBare: false })

const { isContentShown, isLabelPainted, isLabelTruncated } = storeToRefs(useSidebarStore())
</script>
