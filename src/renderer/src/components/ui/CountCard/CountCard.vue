<template>
  <div class="rounded-card border border-border bg-surface p-5">
    <div class="grid size-8 place-items-center rounded-row bg-accent-tint text-accent-strong">
      <slot name="icon" />
    </div>
    <p class="mt-3 text-base text-ink-muted">{{ label }}</p>
    <p class="ds-tabular mt-0.5 text-display text-ink">
      <slot name="value" :value="value">{{ value }}</slot>
    </p>
    <p v-if="caption" class="mt-0.5 text-small text-ink-subtle">{{ caption }}</p>
  </div>
</template>

<script setup lang="ts">
interface Props {
  label: string
  value: string | number
  caption?: string
}

withDefaults(defineProps<Props>(), {
  caption: '',
})
</script>
