<template>
  <label class="relative block">
    <Search
      class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle"
      :size="16"
      :stroke-width="1.5"
      aria-hidden="true"
    />
    <input
      ref="input"
      v-model="model"
      type="search"
      :placeholder="props.placeholder"
      :aria-label="props.placeholder"
      :class="[
        'ds-interactive w-full rounded-row border border-input bg-surface pl-9 text-base text-ink placeholder:text-ink-subtle hover:border-border-strong aria-invalid:border-status-broken [&::-webkit-search-cancel-button]:hidden',
        props.shortcut ? 'pr-12' : 'pr-3',
        height,
      ]"
      v-bind="$attrs"
    />
    <kbd
      v-if="props.shortcut"
      class="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded-control border border-border bg-surface px-1.5 text-caption text-ink-subtle"
    >
      {{ props.shortcut }}
    </kbd>
  </label>
</template>

<script setup lang="ts">
import { Search } from '@lucide/vue'
import { computed, ref } from 'vue'

defineOptions({ inheritAttrs: false })

interface Props {
  placeholder?: string
  shortcut?: string
  size?: 'md' | 'lg'
}

const model = defineModel<string>({ default: '' })

const props = withDefaults(defineProps<Props>(), { placeholder: 'Search', size: 'md' })

const input = ref<HTMLInputElement | null>(null)

const height = computed(() => (props.size === 'lg' ? 'h-10' : 'h-control-xl'))

defineExpose({
  focus: () => input.value?.focus(),
})
</script>
