<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
    <div class="shrink-0 px-8 pt-8 pb-4">
      <PageHeader title="Skills">
        <template #breadcrumbs>
          <span>Inventory</span>
          <span class="px-1.5">›</span>
          <span>Skills</span>
        </template>
        <template #description>Every skill the selected agents read, with where each copy lives.</template>
        <template #actions>
          <Button :disabled="!facts.canInstall" :title="INSTALL_TITLE" data-testid="skills-install" @click="install">
            Install skill…
          </Button>
        </template>
      </PageHeader>
    </div>

    <!-- Persistent, not a toast: absence must not read as "you have none of
         these", and it sits above both panes because it qualifies both. -->
    <Notice v-if="warning !== null" tone="warning" class="mx-8 mb-4 shrink-0" data-testid="skills-source-warning">
      {{ warningCopy }}
      <template #action>
        <Button variant="secondary" size="sm" :title="REVEAL_TITLE">Reveal in Finder</Button>
      </template>
    </Notice>

    <div class="flex min-h-0 flex-1">
      <SkillListPane />

      <section
        class="min-w-0 flex-1 overflow-y-auto"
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
import { computed } from 'vue'
import { RouterView } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import Notice from '@/components/ui/Notice/Notice.vue'
import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'

import SkillListPane from './SkillListPane.vue'
import { useSkillsPrototypeStore } from './store'
import { INSTALL_RUNNING } from './views'
import { REVEAL_TITLE } from '../shared/no-ops'

/**
 * The Skills screen: the shell's page header, a persistent source strip when
 * one is needed, and the split below. The filter lives in the list column, not
 * in the header; the header carries the title and the section's one primary
 * action. The header does not scroll — each pane scrolls its own content — and
 * the selection is the route, so this parent stays mounted while a skill is
 * chosen (`docs/product/skills-ux.md`, `docs/adr/0014`).
 */
const store = useSkillsPrototypeStore()

const facts = computed(() => store.facts)
const warning = computed(() => facts.value.warning ?? null)

const INSTALL_TITLE =
  'Install skill… — this prototype skips the folder picker and opens the write sheet in progress'

const warningCopy = computed(() => {
  const current = warning.value
  if (current === null) return ''
  const condition = current.reason === 'unreadable' ? 'could not be read' : 'was only partly read'
  return `${current.agentName}’s skills folder ${condition}, so this list may be missing skills.`
})

const install = (): void => {
  store.openSheet(INSTALL_RUNNING)
}
</script>
