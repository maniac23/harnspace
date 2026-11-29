<template>
  <div
    class="relative inline-flex h-control-xl items-center rounded-pill bg-surface-raised p-0.5 ring-1 ring-border"
    role="radiogroup"
    v-bind="$attrs"
  >
    <span
      class="pointer-events-none absolute left-0.5 top-0.5 size-control-lg rounded-pill bg-accent transition-transform"
      :class="indicatorTranslateClass"
      aria-hidden="true"
    />

    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      role="radio"
      class="ds-interactive relative flex size-control-lg shrink-0 items-center justify-center rounded-pill p-0"
      :class="isActive(option) ? 'text-on-accent' : 'text-ink-muted hover:text-ink'"
      :aria-checked="isActive(option)"
      :aria-label="option.label"
      :title="option.description"
      :tabindex="isActive(option) ? 0 : -1"
      @click="onClick($event, option)"
      @keydown="onKeydown($event)"
    >
      <component :is="iconFor(option.value)" :size="18" :stroke-width="1.5" aria-hidden="true" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { Monitor, Moon, Sun } from '@lucide/vue'
import { computed, nextTick, type Component } from 'vue'

import type { Theme } from '../../../../../shared/ipc/state'
import type { ThemeOption } from '../../../derive/theme'

defineOptions({ inheritAttrs: false })

interface Props {
  modelValue: Theme
  options: readonly ThemeOption[]
}

const props = defineProps<Props>()

const emit = defineEmits<{
  'update:modelValue': [value: Theme]
}>()

const THEME_ICONS: Record<Theme, Component> = {
  light: Sun,
  dark: Moon,
  system: Monitor,
}

const INDICATOR_TRANSLATE_CLASSES = ['translate-x-0', 'translate-x-7', 'translate-x-14'] as const
const NEXT_KEYS: readonly string[] = ['ArrowRight', 'ArrowDown']
const PREVIOUS_KEYS: readonly string[] = ['ArrowLeft', 'ArrowUp']

const activeIndex = computed(() =>
  Math.max(
    props.options.findIndex((option) => option.value === props.modelValue),
    0,
  ),
)

const indicatorTranslateClass = computed(() => INDICATOR_TRANSLATE_CLASSES[activeIndex.value] ?? 'translate-x-0')

const isActive = (option: ThemeOption): boolean => option.value === props.modelValue

const iconFor = (value: Theme): Component => THEME_ICONS[value]

const choose = (option: ThemeOption): void => {
  emit('update:modelValue', option.value)
}

const onClick = (event: MouseEvent, option: ThemeOption): void => {
  event.stopPropagation()
  choose(option)
}

const onKeydown = async (event: KeyboardEvent): Promise<void> => {
  const isNext = NEXT_KEYS.includes(event.key)
  const isPrevious = PREVIOUS_KEYS.includes(event.key)
  if ((!isNext && !isPrevious) || props.options.length === 0) return
  if (!(event.currentTarget instanceof HTMLElement)) return

  const currentTarget = event.currentTarget
  const direction = isNext ? 1 : -1
  const nextIndex = (activeIndex.value + direction + props.options.length) % props.options.length
  const nextOption = props.options[nextIndex]
  if (nextOption === undefined) return

  event.preventDefault()
  choose(nextOption)
  await nextTick()
  currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button[role="radio"]')[nextIndex]?.focus()
}
</script>
