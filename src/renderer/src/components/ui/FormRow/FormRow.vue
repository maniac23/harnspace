<template>
  <div class="grid grid-cols-[minmax(0,1fr)_minmax(0,22rem)] items-center gap-6 py-4">
    <div class="flex min-w-0 items-center gap-3">
      <slot name="leading" />
      <div class="min-w-0 flex-1">
        <p v-if="label !== undefined || $slots.label" class="text-base font-medium text-ink">
          <slot name="label">{{ label }}</slot>
        </p>
        <p v-if="hint || $slots.hint" class="mt-0.5 text-small text-ink-subtle">
          <slot name="hint">{{ hint }}</slot>
        </p>
      </div>
    </div>
    <div class="justify-self-end">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
interface Props {
  label?: string
  hint?: string
}

defineProps<Props>()
</script>
