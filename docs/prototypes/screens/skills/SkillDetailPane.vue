<template>
  <div v-if="skill !== undefined" class="relative" data-testid="skill-detail">
    <article class="flex flex-col gap-5 px-8 py-6">
      <header class="flex flex-col gap-2">
        <h2 class="text-title-2 text-ink" data-testid="skill-detail-name">{{ skill.name }}</h2>
        <p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-ink-subtle">
          <span>{{ agentCountLabel }}</span>
          <span aria-hidden="true">·</span>
          <span>{{ fileCountLabel }}</span>
          <span aria-hidden="true">·</span>
          <span class="font-mono text-mono">{{ primaryPath(skill) }}</span>
        </p>
        <p
          v-if="skill.description !== undefined"
          class="max-w-prose text-body text-ink-muted"
          data-testid="skill-detail-description"
        >
          {{ skill.description }}
        </p>
      </header>

      <!-- The shipping detail and write sheet draw a resource problem as a
           left-bordered block, not `Notice` (a rounded card with an icon).
           This copies that treatment; a problem variant of `Notice` is a
           recorded component gap, not this page's to invent. -->
      <div
        v-if="problem !== undefined"
        class="flex gap-1.5 border border-border border-l-2 border-l-status-broken bg-surface p-2 px-3"
        data-testid="skill-broken-notice"
      >
        <TriangleAlert :size="14" :stroke-width="1.5" class="mt-px shrink-0 text-status-broken" aria-hidden="true" />
        <p class="text-small text-ink-muted">
          <span class="text-base-medium text-ink">Broken.</span>
          {{ problem }}
        </p>
      </div>

      <section class="flex flex-col gap-1.5" aria-labelledby="skill-installations-label">
        <h3 id="skill-installations-label" class="ds-overline">Installations</h3>
        <table class="w-full border-collapse text-base" data-testid="skill-installations">
          <thead>
            <tr>
              <th class="px-3 py-2 text-left text-caption font-medium uppercase tracking-overline text-ink-muted">
                Agent
              </th>
              <th class="px-3 py-2 text-left text-caption font-medium uppercase tracking-overline text-ink-muted">
                Source
              </th>
              <th class="px-3 py-2 text-left text-caption font-medium uppercase tracking-overline text-ink-muted">
                Path
              </th>
              <th class="px-3 py-2 text-left text-caption font-medium uppercase tracking-overline text-ink-muted">
                Status
              </th>
              <th class="px-3 py-2"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="installation in skill.installations"
              :key="installationKey(installation)"
              class="border-t border-border align-top"
              data-testid="installation"
            >
              <td class="whitespace-nowrap px-3 py-1.5 text-base-medium text-ink">
                {{ AGENT_NAMES[installation.agentId] }}
              </td>
              <td class="px-3 py-1.5">
                <span class="text-caption text-ink-muted">{{ installation.role }}</span>
              </td>
              <td class="px-3 py-1.5">
                <span class="block break-words font-mono text-mono text-ink-subtle" data-testid="installation-path">
                  {{ installation.path }}
                </span>
                <span
                  v-if="installation.isShadowed === true"
                  class="mt-0.5 block text-caption text-ink-subtle"
                  data-testid="installation-caption-shadowed"
                >
                  Not loaded — a later source holds this name
                </span>
                <span
                  v-if="installation.identicalTo !== undefined"
                  class="mt-0.5 block text-caption text-ink-subtle"
                  data-testid="installation-caption-identical"
                >
                  Identical to the {{ installation.identicalTo }} copy
                </span>
                <span
                  v-if="installation.managed !== undefined"
                  class="mt-0.5 block text-caption text-ink-subtle"
                  data-testid="installation-caption-origin"
                >
                  Installed from
                  <span class="font-mono text-mono">{{ installation.managed.origin }}</span>
                  on {{ installation.managed.installedOn }}
                </span>
              </td>
              <td class="px-3 py-1.5">
                <SkillStatus :status="installation.status" />
              </td>
              <td class="whitespace-nowrap px-3 py-1.5">
                <div class="flex justify-end">
                  <button
                    type="button"
                    class="flex size-control-sm items-center justify-center rounded-control text-ink-muted hover:bg-accent-tint"
                    aria-haspopup="menu"
                    :aria-expanded="isMenuOpen(installation)"
                    :aria-label="`Actions for ${AGENT_NAMES[installation.agentId]}`"
                    data-testid="installation-actions"
                    @click="openActions($event, installation)"
                  >
                    ⋯
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </section>
    </article>

    <!-- Reveal is a menu item, not a row button, because three inline buttons
         per row cost the path column its width. The menu is positioned from the
         trigger in the viewport rather than nested in the table: a table cell
         paints its text over an absolutely positioned descendant. -->
    <Menu
      v-if="openMenu !== null"
      class="fixed z-30 -translate-x-full"
      :style="{ left: `${openMenu.x}px`, top: `${openMenu.y}px` }"
      aria-label="Installation actions"
    >
      <MenuItem :title="REVEAL_TITLE">Reveal in Finder</MenuItem>
      <MenuItem v-if="installTarget !== null" @click="installIntoAnotherAgent">Install to another agent…</MenuItem>
      <button
        type="button"
        role="menuitem"
        class="ds-interactive flex h-control-lg w-full items-center rounded-row px-3 text-left text-base text-status-broken hover:bg-accent-tint"
        data-testid="installation-remove"
        @click="remove"
      >
        Remove…
      </button>
    </Menu>

    <div
      v-if="openMenu !== null"
      class="absolute inset-0 z-20"
      data-testid="installation-menu-scrim"
      @click="store.closeMenu()"
    />
  </div>

  <!-- The third selection shape: the route names a skill the last scan did not
       find. It is not the placeholder, because something *was* open. -->
  <div
    v-else-if="name !== ''"
    class="grid h-full place-content-center gap-2 px-9 text-center"
    data-testid="skills-stale"
  >
    <p class="text-title-3 font-medium text-ink-muted">No longer in the last scan</p>
    <p class="max-w-sm text-small text-ink-subtle">
      {{ name }} was open, but the scan that finished did not find it. The list shows what that scan did find.
    </p>
    <div class="mt-2">
      <Button variant="secondary" size="sm" @click="clearSelection">Clear selection</Button>
    </div>
  </div>

  <div v-else class="grid h-full place-content-center gap-2 px-9 text-center" data-testid="skills-placeholder">
    <p class="text-title-3 font-medium text-ink-muted">No skill selected</p>
    <p class="max-w-sm text-small text-ink-subtle">Choose a skill from the list to see where it is installed.</p>
  </div>
</template>

<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import SkillStatus from '@/components/SkillStatus/SkillStatus.vue'
import Button from '@/components/ui/Button/Button.vue'
import Menu from '@/components/ui/Menu/Menu.vue'
import MenuItem from '@/components/ui/MenuItem/MenuItem.vue'

import { normaliseResourceName } from '../../../../src/shared/scan'
import {
  AGENT_NAMES,
  agentCount,
  installTargetFor,
  primaryPath,
  type InstallationFixture,
} from './fixtures'
import { useSkillsPrototypeStore } from './store'
import { problemCodeCopy } from '@/derive/problem-copy'
import { REVEAL_TITLE } from '../shared/no-ops'

/**
 * The detail pane: title-2, the meta line, the description, a Broken notice
 * when there is one, and the Installations table. Files and frontmatter, and
 * the write sheet's preview and outcomes, are #78's.
 *
 * Install and remove are the Installation row's `⋯` actions: a skill spans
 * several agents, so a row's action is the only one that can name the copy it
 * acts on (`docs/product/skills-ux.md`).
 */
const store = useSkillsPrototypeStore()
const route = useRoute()
const router = useRouter()

const name = computed(() => normaliseResourceName(String(route.params.name ?? '')))
const skill = computed(() => store.skillByName(name.value))

const installTarget = computed(() => (skill.value === undefined ? null : installTargetFor(skill.value)))

const agentCountLabel = computed(() => {
  const count = skill.value === undefined ? 0 : agentCount(skill.value)
  return `${count} ${count === 1 ? 'agent' : 'agents'}`
})

const fileCountLabel = computed(() => {
  const count = skill.value?.fileCount ?? 0
  return `${count} ${count === 1 ? 'file' : 'files'}`
})

const problem = computed(() =>
  skill.value?.problem === undefined ? undefined : problemCodeCopy(skill.value.problem, 'skill'),
)

const installationKey = (installation: InstallationFixture): string => `${installation.agentId}:${installation.sourceId}`

const openMenu = computed(() => store.openMenu)
const openInstallation = computed(() => openMenu.value?.installation ?? null)

const isMenuOpen = (installation: InstallationFixture): boolean => openMenu.value?.installation === installation

/** The menu hangs from the button's trailing edge, so the last column never overflows. */
const openActions = (event: MouseEvent, installation: InstallationFixture): void => {
  if (!(event.currentTarget instanceof HTMLElement)) return
  const rect = event.currentTarget.getBoundingClientRect()
  store.toggleMenu(installation, rect.right, rect.bottom + 6)
}

const clearSelection = (): void => {
  void router.replace({ name: 'skills' })
}

/** The agent was chosen first; the sheet is drawn in progress, not previewed, in #77. */
const installIntoAnotherAgent = (): void => {
  const current = skill.value
  const target = installTarget.value
  if (current === undefined || target === null) return
  store.openSheet({
    operation: 'install',
    phase: 'running',
    resourceName: current.name,
    agentId: target.agentId,
    targetPath: target.path,
  })
}

/** Remove acts on the row the menu names, never on the skill as a whole. */
const remove = (): void => {
  const current = skill.value
  const installation = openInstallation.value
  if (current === undefined || installation === null) return
  store.openSheet({
    operation: 'remove',
    phase: 'running',
    resourceName: current.name,
    agentId: installation.agentId,
    targetPath: installation.path,
  })
}

// A menu opened against one skill must never act on another.
watch(
  () => route.fullPath,
  () => store.closeMenu(),
)
</script>
