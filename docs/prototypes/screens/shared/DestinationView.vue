<template>
  <div class="min-h-0 flex-1 overflow-y-auto">
    <div class="px-8 pt-8 pb-12">
      <PageHeader :title="title">
        <template #breadcrumbs>
          <span>{{ group }}</span>
          <span class="px-1.5">›</span>
          <span>{{ section }}</span>
        </template>
        <template #description> A destination this prototype registers so a link lands somewhere real. </template>
      </PageHeader>

      <div class="mt-2 flex flex-col gap-4">
        <Notice tone="neutral">
          Nothing on this page is drawn yet. A row or an action in this prototype links here; the screen itself belongs
          to a later prototype.
        </Notice>
        <p class="font-mono text-mono text-ink-subtle">{{ route.fullPath }}</p>
        <div>
          <Button as-child>
            <RouterLink :to="backTo">{{ backLabel }}</RouterLink>
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import Notice from '@/components/ui/Notice/Notice.vue'
import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'

/**
 * A standstill, drawn honestly: a screen names a skill, an MCP entry, a plugin
 * group, Settings → Agents or the backups a Drifted row can be restored from,
 * and every one of those has to be a route this page actually has rather than a
 * dead link. The paths are the ones `renderer-host.md` ships for those
 * destinations; the screens are other prototypes'.
 */
interface Props {
  /** The screen whose links land here, so the way back is never a dead end. */
  backTo?: string
  backLabel?: string
}

withDefaults(defineProps<Props>(), { backTo: '/dashboard', backLabel: 'Back to Dashboard' })

const route = useRoute()

const section = computed(() => String(route.meta.section ?? 'Not found'))
const group = computed(() => String(route.meta.group ?? 'Unknown'))
const title = computed(() => {
  const name = route.params.name
  return typeof name === 'string' ? name : section.value
})
</script>
