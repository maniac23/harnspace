<template>
  <div class="min-h-0 flex-1 overflow-y-auto" data-scroller data-testid="settings-scroll">
    <div class="mx-auto flex w-full max-w-4xl flex-col gap-8 px-8 pt-8 pb-12">
      <PageHeader title="Settings">
        <template #breadcrumbs>
          <span>System</span>
          <span class="px-1.5">›</span>
          <span>Settings</span>
        </template>
        <template #description>{{ store.facts.description }}</template>
      </PageHeader>

      <GeneralSection />
      <AgentsSection />
      <BackupsSection />
      <AboutSection />
    </div>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'

import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'

import AboutSection from './AboutSection.vue'
import AgentsSection from './AgentsSection.vue'
import BackupsSection from './BackupsSection.vue'
import GeneralSection from './GeneralSection.vue'
import { useSettingsPrototypeStore } from './store'

/**
 * One page, four sections in the order #82 asks for. The app's SettingsNav is
 * settings-local navigation; the shell header replaces it here (#75, ADR 0014),
 * so the section headings are the page's own order.
 *
 * `/settings/agents` and its siblings are links the rest of the app already
 * writes. The page is one scroller, so those paths start at their section
 * rather than at the top of General.
 */
const store = useSettingsPrototypeStore()
const route = useRoute()

const SECTION_BY_PATH: Readonly<Record<string, string>> = {
  '/settings/agents': 'agents',
  '/settings/backups': 'backups',
  '/settings/about': 'about',
}

const scrollToRouteSection = (): void => {
  const section = SECTION_BY_PATH[route.path]
  if (section === undefined) return
  void nextTick(() => {
    document.querySelector(`[data-testid="settings-${section}-section"]`)?.scrollIntoView({ block: 'start' })
  })
}

onMounted(scrollToRouteSection)
watch(() => route.path, scrollToRouteSection)
</script>
