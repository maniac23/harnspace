<template>
  <section class="rounded-card border border-border bg-surface">
    <header
      v-if="title || $slots.header || $slots.action"
      class="flex items-baseline justify-between gap-4 px-5 pb-3 pt-5"
    >
      <h2 class="text-title-3 text-ink">
        <slot name="header">{{ title }}</slot>
      </h2>
      <slot name="action" />
    </header>
    <div :class="title || $slots.header ? 'px-5 pb-5' : 'p-5'">
      <slot />
    </div>
  </section>
</template>

<script setup lang="ts">
interface Props {
  title?: string
}

defineProps<Props>()
</script>
