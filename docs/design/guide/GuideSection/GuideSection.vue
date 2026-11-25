<template>
  <section :id="id" class="mb-12 scroll-mt-6">
    <div class="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 class="text-title-2 text-ink">{{ title }}</h2>
      <span v-if="note" class="text-small text-ink-subtle">{{ note }}</span>
    </div>
    <slot />
  </section>
</template>

<script setup lang="ts">
interface Props {
  id: string
  title: string
  note?: string
}

withDefaults(defineProps<Props>(), { note: '' })
</script>
