<template>
  <div class="min-h-0 flex-1 overflow-y-auto">
    <div class="px-8 pt-8 pb-12">
      <PageHeader title="Not found">
        <template #breadcrumbs>
          <span>Unknown</span>
          <span class="px-1.5">›</span>
          <span>Not found</span>
        </template>
        <template #description>
          No route in this prototype answers to
          <span class="font-mono text-mono">{{ route.fullPath }}</span>.
        </template>
      </PageHeader>

      <div class="mt-2 flex flex-col gap-4">
        <Notice tone="neutral">
          This page registers its own screen, the destinations its rows and actions name, and the sidebar’s sections.
          Anything else is unknown — the app has a NotFound screen for the same reason.
        </Notice>
        <div>
          <Button as-child>
            <RouterLink :to="props.backTo">{{ props.backLabel }}</RouterLink>
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { RouterLink, useRoute } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import Notice from '@/components/ui/Notice/Notice.vue'
import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'

/**
 * The catch-all. A prototype that answers every hash with "belongs to a later
 * prototype" would dress a 404 as a destination; this one says what the app
 * says, which is that the path is unknown.
 */
interface Props {
  backTo?: string
  backLabel?: string
}

const props = withDefaults(defineProps<Props>(), {
  backTo: '/dashboard',
  backLabel: 'Back to Dashboard',
})

const route = useRoute()
</script>
