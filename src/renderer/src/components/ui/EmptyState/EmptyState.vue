<template>
  <div class="flex flex-col items-center gap-2 rounded-card border border-border bg-surface px-6 py-12 text-center">
    <div class="text-ink-subtle"><slot name="icon" /></div>
    <h3 class="text-title-3 text-ink"><slot name="title" /></h3>
    <p class="max-w-sm text-base text-ink-muted"><slot name="description" /></p>
    <div v-if="$slots.action" class="mt-2"><slot name="action" /></div>
  </div>
</template>
