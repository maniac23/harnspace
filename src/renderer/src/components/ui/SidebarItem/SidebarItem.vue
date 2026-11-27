<template>
  <RouterLink
    :to="to"
    :aria-current="isSectionCurrent ? 'page' : undefined"
    class="ds-interactive flex items-center rounded-row text-ink-muted hover:text-ink aria-[current=page]:bg-accent-tint aria-[current=page]:font-medium aria-[current=page]:text-ink"
    :class="isContentShown ? 'h-row-sidebar gap-2.5 px-2.5' : 'h-10 justify-center'"
    data-highlight-row
  >
    <span class="grid size-4 shrink-0 place-items-center">
      <slot name="icon" />
    </span>
    <span
      class="min-w-0 whitespace-nowrap"
      :class="[
        isContentShown ? (isLabelTruncated ? 'truncate' : 'overflow-hidden') : 'sr-only',
        isLabelPainted ? 'opacity-100' : 'opacity-0',
        'ds-sidebar-fade',
      ]"
    >
      <slot />
    </span>
  </RouterLink>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import { RouterLink, useRouter, type RouteLocationRaw } from 'vue-router'

import { useCurrentPath } from '../../../composables/useCurrentPath'
import { useSidebarStore } from '../../../stores/sidebar'

/**
 * A sidebar row is a route, not an `<a href>`: `RouterLink` keeps history in
 * the router and supplies `href`. The current marker is the row's own, not
 * `RouterLink`'s exact-match one: a section owns its children, so Skills stays
 * current on `/skills/:name` (`useCurrentPath`). In the rail the label stays in
 * the accessibility tree; only its paint is removed.
 *
 * The row paints no hover background of its own: it hands the shared surface
 * its position. The label ellipsis is held off while it fades, because an
 * ellipsis appearing mid-collapse reads as a text change.
 */
interface Props {
  to: RouteLocationRaw
}

const props = defineProps<Props>()

const router = useRouter()
const { isCurrent } = useCurrentPath()
const isSectionCurrent = computed(() => isCurrent(router.resolve(props.to).path))
const { isContentShown, isLabelPainted, isLabelTruncated } = storeToRefs(useSidebarStore())
</script>
