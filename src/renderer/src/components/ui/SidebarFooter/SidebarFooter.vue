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
      :class="isContentShown ? 'w-full h-control-lg!' : 'size-control-xl! justify-center rounded-pill px-0'"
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
 * the 28px control height; the `!` is Tailwind's important modifier, because the
 * Button's `md` size also sets a height and its 24px rule is emitted later.
 * In the rail the status and the button's label stay in the accessibility tree
 * but leave the picture, and the button becomes the chrome prototype's 32px
 * circle — an equal-sided control rather than a squat pill. The rail also keeps
 * the `!`, for the same reason: the `md` height would otherwise leave it 24px
 * tall and 32px wide rather than round.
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
