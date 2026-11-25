<template>
  <input
    v-model="model"
    class="ds-interactive h-control-xl w-full rounded-row border border-input bg-surface px-3 text-base text-ink placeholder:text-ink-subtle hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-status-broken"
    v-bind="$attrs"
  />
</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false })

/**
 * The attrs land on the input, not the wrapper, so `data-testid`, `name`,
 * `type`, `aria-invalid` and a consumer's class all reach the field. The focus
 * ring is the global one from `base.css`; nothing here removes it.
 */
const model = defineModel<string>({ default: '' })
</script>
