<template>
  <div class="relative">
    <select
      :id="id"
      v-model="model"
      :name="name"
      :disabled="disabled"
      class="ds-interactive h-control-xl w-full appearance-none rounded-row border border-input bg-surface pl-3 pr-9 text-base text-ink hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-status-broken"
      v-bind="$attrs"
    >
      <slot />
    </select>
    <ChevronDown
      class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-subtle"
      :size="14"
      :stroke-width="1.5"
      aria-hidden="true"
    />
  </div>
</template>

<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'

defineOptions({ inheritAttrs: false })

interface Props {
  id?: string
  name?: string
  disabled?: boolean
}

const model = defineModel<string>({ default: '' })

defineProps<Props>()
</script>
