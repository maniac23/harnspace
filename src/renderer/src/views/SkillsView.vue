<template>
  <main class="flex min-h-screen flex-col bg-canvas" data-testid="skills">
    <header class="flex h-(--ah-size-toolbar) shrink-0 items-center border-b border-border px-(--ah-space-6)">
      <h1 class="text-title-3 text-text">Skills</h1>
    </header>

    <section v-if="store.skills.kind === 'rows'" class="flex flex-1 flex-col bg-surface" aria-label="Skills">
      <SkillSourceWarnings v-if="warnings.length > 0" :warnings="warnings" />

      <ul role="list" data-testid="skills-list">
        <li
          v-for="row in store.skills.rows"
          :key="row.key"
          class="flex h-(--ah-size-row-list) items-center gap-(--ah-space-4) px-(--ah-space-6)"
          data-testid="skill-row"
        >
          <span class="flex min-w-0 flex-1 items-baseline gap-(--ah-space-4)">
            <span class="max-w-[60%] truncate text-base-medium text-text" data-testid="skill-name">
              {{ row.name }}
            </span>
            <span
              v-if="row.description !== undefined"
              class="min-w-0 flex-1 truncate text-small text-text-muted"
              data-testid="skill-description"
            >
              {{ row.description }}
            </span>
          </span>
          <SkillStatus :status="row.status" />
        </li>
      </ul>
    </section>

    <section v-else-if="store.skills.kind === 'empty'" class="flex flex-1 flex-col bg-surface">
      <SkillSourceWarnings v-if="warnings.length > 0" :warnings="warnings" />

      <div class="px-(--ah-space-9)">
        <div class="mx-auto flex max-w-xl flex-col gap-(--ah-space-5) py-(--ah-space-12)" data-testid="skills-empty">
          <h2 class="text-title-3 text-text">No skills found</h2>

          <p v-if="store.skills.sources.length === 0" class="text-body text-text-muted">
            No agents are selected, so nothing was read.
          </p>
          <p v-else class="text-body text-text-muted">
            No skills were found. These are the skill folders the agents look in on this Mac:
          </p>

          <div v-if="store.skills.sources.length > 0" class="flex flex-col gap-(--ah-space-4)">
            <SkillSourceCard v-for="source in store.skills.sources" :key="sourceKey(source)" :source="source" />
          </div>
        </div>
      </div>
    </section>

    <section
      v-else-if="store.skills.kind === 'error'"
      class="flex flex-1 flex-col bg-surface"
      data-testid="skills-error"
    >
      <div class="px-(--ah-space-9)">
        <div
          class="mx-auto mt-(--ah-space-9) max-w-xl border-l border-status-broken bg-surface-raised p-(--ah-space-6)"
        >
          <h2 class="text-base-medium text-text">A skills folder could not be read</h2>
          <p class="mt-(--ah-space-2) text-small text-text-muted">
            This list may be missing skills, because one or more agent folders could not be opened.
          </p>
          <div class="mt-(--ah-space-5) flex flex-col gap-(--ah-space-4)">
            <SkillSourceCard v-for="source in store.skills.sources" :key="sourceKey(source)" :source="source" />
          </div>
        </div>
      </div>
    </section>

    <section v-else class="flex-1 px-(--ah-space-9)" data-testid="skills-no-scan">
      <p class="py-(--ah-space-12) text-body text-text-muted">No scan has finished yet, so there is nothing to list.</p>
    </section>
  </main>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import SkillSourceCard from '../components/SkillSourceCard/SkillSourceCard.vue'
import SkillSourceWarnings from '../components/SkillSourceWarnings/SkillSourceWarnings.vue'
import SkillStatus from '../components/SkillStatus/SkillStatus.vue'
import type { SkillSource, SkillSourceWarning } from '../derive/skills'
import { useAppStateStore } from '../stores/app-state'

// This ticket's screen is the list alone: the filter, the detail pane and the
// install flow arrive with the split view (#27). The rows and the four states
// all come from the one pushed state (`docs/product/skills-ux.md`).
const store = useAppStateStore()

const warnings = computed<readonly SkillSourceWarning[]>(() => {
  const surface = store.skills
  return surface.kind === 'rows' || surface.kind === 'empty' ? surface.warnings : []
})

const sourceKey = (source: SkillSource): string => `${source.agentId}:${source.sourceId}`
</script>
