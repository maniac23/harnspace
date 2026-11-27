<template>
  <button
    type="button"
    role="menuitem"
    :disabled="disabled"
    data-highlight-row
    class="ds-interactive flex h-control-lg w-full items-center rounded-row px-3 text-left text-base disabled:pointer-events-none disabled:text-ink-subtle"
    :class="tone === 'danger' ? 'text-status-broken' : 'text-ink'"
  >
    <slot />
  </button>
</template>

<script setup lang="ts">
interface Props {
  disabled?: boolean
  /** A destructive item: the one menu action that removes something. */
  tone?: 'default' | 'danger'
}

withDefaults(defineProps<Props>(), { tone: 'default' })
</script>
