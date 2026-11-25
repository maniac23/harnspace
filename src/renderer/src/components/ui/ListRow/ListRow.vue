<template>
  <component
    :is="to ? RouterLink : 'div'"
    v-bind="to ? { to } : {}"
    class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-3"
    :class="[compact ? 'min-h-row-table' : 'py-2.5', to ? 'ds-interactive hover:bg-accent-tint' : '']"
  >
    <div class="flex min-w-0 items-center gap-3">
      <slot name="leading" />
      <div class="min-w-0">
        <div class="flex min-w-0 items-baseline gap-2">
          <span class="truncate text-base-medium text-ink"><slot name="name" /></span>
          <span v-if="$slots.description" class="truncate text-base text-ink-muted">
            <slot name="description" />
          </span>
        </div>
        <p v-if="$slots.meta" class="mt-0.5 truncate text-small text-ink-muted">
          <slot name="meta" />
        </p>
      </div>
    </div>
    <div class="flex shrink-0 items-center gap-3">
      <slot name="status" />
      <slot name="trailing" />
    </div>
  </component>
</template>

<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'

/**
 * A row is a `div` until it has a destination; with `to` it becomes a
 * `RouterLink` and inherits its `aria-current` for the current route, so a
 * navigable row is a real link rather than a click handler on a box.
 */
interface Props {
  compact?: boolean
  to?: RouteLocationRaw
}

withDefaults(defineProps<Props>(), {
  compact: false,
})
</script>
