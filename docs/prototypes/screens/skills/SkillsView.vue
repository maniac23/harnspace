<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
    <!-- Persistent, not a toast: absence must not read as "you have none of
         these", and it sits above both panes because it qualifies both. -->
    <Notice v-if="warning !== null" tone="warning" class="mx-5 mt-5 mb-5 shrink-0" data-testid="skills-source-warning">
      {{ warningCopy }}
      <template #action>
        <Button variant="secondary" size="sm" :title="REVEAL_TITLE">Reveal in Finder</Button>
      </template>
    </Notice>

    <!-- The section's title, count and filters belong to the list they narrow,
         so the split starts at the top of the content area and the list header
         is the only header. The one exception left is the source strip, which
         qualifies both panes and therefore sits above them. -->
    <div class="flex min-h-0 flex-1">
      <SkillListPane @focus-detail="focusDetail" />

      <section
        ref="detailPane"
        class="min-w-0 flex-1 overflow-y-auto bg-surface"
        aria-label="Skill detail"
        tabindex="-1"
        data-testid="skills-detail-pane"
      >
        <RouterView />
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterView } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import Notice from '@/components/ui/Notice/Notice.vue'

import { REVEAL_TITLE } from '../shared/no-ops'
import SkillListPane from './SkillListPane.vue'
import { useSkillsPrototypeStore } from './store'

/**
 * The Skills screen: the source strip when one is needed, and the split. The
 * list header carries the section title, the search field and the status
 * chips; the detail carries the write entry points. The panes scroll
 * independently and the selection is the route, so this parent stays mounted
 * while a skill is chosen (`docs/product/skills-ux.md`).
 */
const store = useSkillsPrototypeStore()
const detailPane = ref<HTMLElement | null>(null)

const facts = computed(() => store.facts)
const warning = computed(() => facts.value.warning ?? null)

const warningCopy = computed(() => {
  const current = warning.value
  if (current === null) return ''
  const condition = current.reason === 'unreadable' ? 'could not be read' : 'was only partly read'
  return `${current.agentName}’s skills folder ${condition}, so this list may be missing skills.`
})

/** `Return` on the list hands the keyboard to the pane it just filled. */
const focusDetail = (): void => {
  detailPane.value?.focus()
}
</script>
