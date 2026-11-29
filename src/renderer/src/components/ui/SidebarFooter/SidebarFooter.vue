<template>
  <div class="flex flex-col gap-1" :class="isContentShown ? '' : 'items-center'">
    <p
      v-if="status !== undefined"
      class="ds-sidebar-fade px-1 pt-0.5 pb-2 text-small text-ink-subtle"
      :class="[isContentShown ? '' : 'sr-only', isLabelPainted ? 'opacity-100' : 'opacity-0']"
    >
      {{ status }}
    </p>
    <Button
      :variant="variant"
      :title="actionTitle"
      :class="isContentShown ? 'w-full h-control-lg' : 'size-control-xl justify-center rounded-pill px-0'"
      @click="emit('action')"
    >
      <slot name="icon" />
      <span
        class="ds-sidebar-fade"
        :class="[isContentShown ? '' : 'sr-only', isLabelPainted ? 'opacity-100' : 'opacity-0']"
      >
        {{ actionLabel }}
      </span>
    </Button>
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'

import { useSidebarStore } from '../../../stores/sidebar'
import Button from '../Button/Button.vue'
import type { ButtonVariants } from '../Button/variants'

/**
 * The navigation column's footer: scan freshness plus one action, which is all
 * ADR 0014 puts there. Open, the status is a line above a full-width button at
 * the 28px control height and, in the rail, the 32px square. `Button` merges
 * through `cn`, so the height asked for here displaces the `md` size's 24px
 * one, and `size` displaces it outright on both axes, instead of both classes
 * surviving to be settled by CSS source order.
 *
 * In the rail the status and the button's label stay in the accessibility tree
 * but leave the picture, and the button becomes the chrome prototype's 32px
 * circle — an equal-sided control rather than a squat pill.
 */
interface Props {
  status?: string
  actionLabel: string
  actionTitle?: string
  variant?: ButtonVariants['variant']
}

withDefaults(defineProps<Props>(), { variant: 'secondary' })

const emit = defineEmits<{ action: [] }>()

const { isContentShown, isLabelPainted } = storeToRefs(useSidebarStore())
</script>
