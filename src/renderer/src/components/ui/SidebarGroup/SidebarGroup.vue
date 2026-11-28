<template>
  <div class="pb-4">
    <p
      class="ds-overline ds-sidebar-fade pb-1.5"
      :class="[isContentShown ? 'px-2.5' : 'sr-only', isLabelPainted ? 'opacity-100' : 'opacity-0']"
    >
      {{ label }}
    </p>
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

const { isContentShown, isLabelPainted } = storeToRefs(useSidebarStore())
</script>
