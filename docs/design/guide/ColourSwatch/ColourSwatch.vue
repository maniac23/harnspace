<template>
  <div class="rounded-card border border-border bg-surface p-3">
    <div class="mb-2 h-10 rounded-row border border-border" :style="{ background: `var(--ds-${name})` }" />
    <p class="text-base text-ink">{{ name }}</p>
    <p class="ds-tabular text-small text-ink-subtle">{{ value }}</p>
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed } from 'vue'

import { useGuideThemeStore } from '../useGuideTheme'

interface Props {
  name: string
}

const props = defineProps<Props>()

const { theme } = storeToRefs(useGuideThemeStore())

/** Read from the stylesheet, so the swatch prints the value it is painted with. */
const value = computed(() => {
  void theme.value
  return getComputedStyle(document.documentElement).getPropertyValue(`--ds-${props.name}`).trim()
})
</script>
