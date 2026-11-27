<template>
  <div v-if="skill !== undefined" class="relative" data-testid="skill-detail">
    <article class="flex w-full flex-col gap-7 px-8 py-7">
      <header class="flex gap-4">
        <IconTile size="lg" tone="neutral" class="mt-1">
          <SkillGlyph :icon="skill.icon" :size="28" />
        </IconTile>

        <div class="flex min-w-0 flex-1 flex-col gap-3">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <h2 class="truncate text-title-1 text-ink" data-testid="skill-detail-name">{{ skill.name }}</h2>
              <p class="mt-0.5 text-small text-ink-subtle">Skill · {{ primaryAgentName }}</p>
            </div>

            <div class="flex shrink-0 items-center gap-2">
              <StatusChip :status="health" />
              <button
                type="button"
                :class="ICON_BUTTON"
                aria-haspopup="menu"
                :aria-expanded="skillMenu !== null"
                aria-label="Skill actions"
                data-testid="skill-actions"
                @click="openSkillActions"
              >
                <Ellipsis :size="16" :stroke-width="1.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <p
            v-if="skill.description !== undefined"
            class="max-w-prose text-body text-ink-muted"
            data-testid="skill-detail-description"
          >
            {{ skill.description }}
          </p>

          <div class="flex flex-wrap items-center gap-2">
            <span
              class="inline-flex h-6 items-center gap-1.5 rounded-pill bg-canvas px-2.5 text-small text-ink-muted"
              role="img"
              :aria-label="`Detected for ${agentNamesLabel}`"
              data-testid="skill-agents"
            >
              <span v-for="agentId in liveAgents" :key="agentId" :title="AGENT_NAMES[agentId]">
                <AgentGlyph :agent="agentId" :size="14" />
              </span>
            </span>
            <span :class="META_CHIP">
              <Package :size="14" :stroke-width="1.5" aria-hidden="true" />
              {{ installationCountLabel }}
            </span>
          </div>
        </div>
      </header>

      <div class="border-t border-border" />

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

      <section class="flex flex-col gap-3" aria-labelledby="skill-installations-label">
        <h3 id="skill-installations-label" class="text-title-3 text-ink">Installations</h3>

        <article
          v-for="installation in skill.installations"
          :key="installationKey(installation)"
          class="flex items-center gap-3 rounded-card border border-border bg-canvas p-3"
          data-testid="installation"
        >
          <IconTile size="md" tone="raised">
            <Terminal :size="16" :stroke-width="1.5" aria-hidden="true" />
          </IconTile>

          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <p class="text-title-3 text-ink">{{ AGENT_NAMES[installation.agentId] }}</p>
            <p class="break-words font-mono text-mono text-ink-subtle" data-testid="installation-path">
              {{ installation.path }}
            </p>
            <p class="flex items-center gap-1.5 text-small text-ink-muted" data-testid="installation-caption">
              <span class="size-1.5 shrink-0 rounded-full" :class="captionDot(installation)" aria-hidden="true" />
              {{ caption(installation) }}
            </p>
          </div>

          <div class="flex shrink-0 items-center gap-1.5">
            <StatusChip :status="installation.status" />
            <button
              type="button"
              :class="ICON_BUTTON"
              :title="REVEAL_TITLE"
              :aria-label="`Reveal ${AGENT_NAMES[installation.agentId]} in Finder`"
            >
              <ExternalLink :size="15" :stroke-width="1.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              :class="ICON_BUTTON"
              aria-haspopup="menu"
              :aria-expanded="isMenuOpen(installation)"
              :aria-label="`Actions for ${AGENT_NAMES[installation.agentId]}`"
              data-testid="installation-actions"
              @click="openActions($event, installation)"
            >
              <Ellipsis :size="15" :stroke-width="1.5" aria-hidden="true" />
            </button>
          </div>
        </article>
      </section>

      <section class="flex flex-col gap-3" aria-labelledby="skill-details-label">
        <h3 id="skill-details-label" class="text-title-3 text-ink">Skill details</h3>
        <dl class="grid grid-cols-[10rem_1fr] gap-x-6 gap-y-2 text-body">
          <template v-for="row in detailRows" :key="row.label">
            <dt class="text-ink-muted">{{ row.label }}</dt>
            <dd class="m-0 text-ink">{{ row.value }}</dd>
          </template>
        </dl>
      </section>

      <section class="flex flex-col gap-3" aria-labelledby="skill-preview-label">
        <div class="flex items-center justify-between gap-3">
          <h3 id="skill-preview-label" class="text-title-3 text-ink">Content preview</h3>

          <div class="inline-flex rounded-pill bg-canvas p-0.5" role="group" aria-label="Content preview">
            <button
              v-for="tab in PREVIEW_TABS"
              :key="tab.id"
              type="button"
              class="ds-interactive h-6 rounded-pill px-3 text-small font-medium"
              :class="tab.id === previewTab ? 'bg-accent text-on-accent' : 'text-ink-muted hover:text-ink'"
              :aria-pressed="tab.id === previewTab"
              :data-preview="tab.id"
              @click="previewTab = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>
        </div>

        <div class="overflow-hidden rounded-row border border-border bg-canvas" data-testid="skill-preview">
          <div v-for="(line, index) in previewLines" :key="index" class="flex gap-3 px-3 py-1 first:pt-2 last:pb-2">
            <span class="ds-tabular w-5 shrink-0 text-right font-mono text-mono text-ink-subtle" aria-hidden="true">
              {{ index + 1 }}
            </span>
            <span class="min-w-0 whitespace-pre-wrap font-mono text-mono text-ink">{{ line }}</span>
          </div>
        </div>
      </section>
    </article>

    <!-- The header's actions. It carries the section's write entry points so the
         split needs no toolbar of its own; Remove stays on the Installation row,
         because only the row can name the copy it would delete. -->
    <Menu
      v-if="skillMenu !== null"
      class="fixed z-30 -translate-x-full"
      :style="{ left: `${skillMenu.x}px`, top: `${skillMenu.y}px` }"
      aria-label="Skill actions"
    >
      <MenuItem :title="REVEAL_TITLE">Reveal in Finder</MenuItem>
      <MenuItem v-if="canInstallToAnotherAgent" @click="installIntoAnotherAgent">Install to another agent…</MenuItem>
    </Menu>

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
      <MenuItem v-if="canInstallToAnotherAgent" @click="installIntoAnotherAgent">Install to another agent…</MenuItem>
      <button
        type="button"
        role="menuitem"
        data-highlight-row
        class="ds-interactive flex h-control-lg w-full items-center rounded-row px-3 text-left text-base text-status-broken"
        data-testid="installation-remove"
        @click="remove"
      >
        Remove…
      </button>
    </Menu>

    <div
      v-if="skillMenu !== null"
      class="absolute inset-0 z-20"
      data-testid="skill-menu-scrim"
      @click="store.closeSkillMenu()"
    />
    <div
      v-if="openMenu !== null"
      class="absolute inset-0 z-20"
      data-testid="installation-menu-scrim"
      @click="store.closeMenu()"
    />
  </div>

  <!-- The third selection shape: the route names a skill the last scan did not
       find. It is not the placeholder, because something *was* open. -->
  <div v-else-if="name !== ''" class="grid h-full place-content-center gap-3 px-9 text-center" data-testid="skills-stale">
    <IconTile size="lg" tone="neutral" class="mx-auto">
      <TriangleAlert :size="28" :stroke-width="1.5" class="text-status-broken" aria-hidden="true" />
    </IconTile>
    <p class="text-title-3 font-medium text-ink-muted">No longer in the last scan</p>
    <p class="max-w-sm text-small text-ink-subtle">
      {{ name }} was open, but the scan that finished did not find it. The list shows what that scan did find.
    </p>
    <div class="mt-2">
      <Button variant="secondary" size="sm" @click="clearSelection">Clear selection</Button>
    </div>
  </div>

  <div v-else class="grid h-full place-content-center gap-3 px-9 text-center" data-testid="skills-placeholder">
    <IconTile size="lg" tone="neutral" class="mx-auto">
      <FileText :size="28" :stroke-width="1.5" aria-hidden="true" />
    </IconTile>
    <p class="text-title-3 font-medium text-ink-muted">No skill selected</p>
    <p class="max-w-sm text-small text-ink-subtle">Choose a skill from the list to see where it is installed.</p>
  </div>
</template>

<script setup lang="ts">
import { Ellipsis, ExternalLink, FileText, Package, Terminal, TriangleAlert } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import IconTile from '@/components/ui/IconTile/IconTile.vue'
import Menu from '@/components/ui/Menu/Menu.vue'
import MenuItem from '@/components/ui/MenuItem/MenuItem.vue'
import { problemCodeCopy } from '@/derive/problem-copy'

import type { AgentId } from '../../../../src/shared/agents'
import { normaliseResourceName } from '../../../../src/shared/scan'
import {
  AGENT_NAMES,
  agentCount,
  copyTargetsFor,
  liveInstallations,
  otherReadersFor,
  removePathsFor,
  summaryStatus,
  type InstallationFixture,
} from './fixtures'
import { REVEAL_TITLE } from '../shared/no-ops'
import AgentGlyph from '../shared/AgentGlyph.vue'
import SkillGlyph from './SkillGlyph.vue'
import StatusChip from '../shared/StatusChip.vue'
import { useSkillsPrototypeStore } from './store'

/**
 * The detail pane: the glyph, the name, the agent it came from, a health chip,
 * the description, the three facts a decision needs, the Installations, a
 * two-column Skill details block and a raw Content preview. The Broken notice
 * still sits above the Installations when the skill has a problem.
 *
 * Install and remove are the Installation row's `⋯` actions: a skill spans
 * several agents, so a row's action is the only one that can name the copy it
 * acts on (`docs/product/skills-ux.md`). The header's `⋯` only carries the
 * section-level write entry point and Reveal.
 */
const store = useSkillsPrototypeStore()
const route = useRoute()
const router = useRouter()

const name = computed(() => normaliseResourceName(String(route.params.name ?? '')))
const skill = computed(() => store.skillByName(name.value))

/** The writable agents without a live copy; the row menu hides when there are none. */
const copyTargets = computed(() => (skill.value === undefined ? [] : copyTargetsFor(skill.value)))
const canInstallToAnotherAgent = computed(() => copyTargets.value.length > 0)

const FORMAT = 'Markdown'

const META_CHIP = 'inline-flex h-6 items-center gap-1.5 rounded-pill bg-canvas px-2.5 text-small text-ink-muted'
const ICON_BUTTON =
  'ds-interactive flex size-control-lg shrink-0 items-center justify-center rounded-pill border border-border bg-surface-raised text-ink-muted hover:bg-accent-tint'

const agentCountLabel = computed(() => {
  const count = skill.value === undefined ? 0 : agentCount(skill.value)
  return `${count} ${count === 1 ? 'agent' : 'agents'}`
})

const installationCountLabel = computed(() => {
  const count = skill.value?.installations.length ?? 0
  return `${count} ${count === 1 ? 'installation' : 'installations'}`
})

const primaryAgentName = computed(() => {
  const current = skill.value
  const first = current === undefined ? undefined : liveInstallations(current)[0]
  return first === undefined ? 'No agent' : AGENT_NAMES[first.agentId]
})

/** The agents the skill is installed for, in the scan's order, each once. */
const liveAgents = computed<readonly AgentId[]>(() => {
  const current = skill.value
  if (current === undefined) return []
  return [...new Set(liveInstallations(current).map((installation) => installation.agentId))]
})

const agentNamesLabel = computed(() => {
  const names = liveAgents.value.map((agentId) => AGENT_NAMES[agentId])
  return names.length === 0 ? 'no agent' : names.join(', ')
})

/** Healthy is the absence of a problem, not a fifth Installation status. */
const health = computed(() => {
  if (skill.value === undefined) return 'healthy'
  const status = summaryStatus(skill.value)
  return status === 'drifted' || status === 'broken' ? status : 'healthy'
})

const problem = computed(() =>
  skill.value?.problem === undefined ? undefined : problemCodeCopy(skill.value.problem, 'skill'),
)

const detailRows = computed(() => [
  { label: 'Source', value: 'Local filesystem' },
  { label: 'Format', value: FORMAT },
  { label: 'Last modified', value: skill.value?.lastModified ?? '' },
  { label: 'Installed in', value: agentCountLabel.value },
])

type PreviewTab = 'overview' | 'skill-md'

const PREVIEW_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'skill-md', label: 'SKILL.md' },
] as const satisfies readonly { readonly id: PreviewTab; readonly label: string }[]

const previewTab = ref<PreviewTab>('overview')

/** The body is shown raw, never rendered: a Markdown renderer is a sanitizer this screen does not own. */
const overviewLines = computed(() => {
  const current = skill.value
  if (current === undefined) return []
  return [
    `# ${current.name.charAt(0).toUpperCase()}${current.name.slice(1)}`,
    current.description ?? 'No description in the frontmatter.',
  ]
})

const skillMdLines = computed(() => {
  const current = skill.value
  if (current === undefined) return []
  return ['---', `name: ${current.name}`, `description: ${current.description ?? ''}`, '---']
})

const previewLines = computed(() => (previewTab.value === 'overview' ? overviewLines.value : skillMdLines.value))

const installationKey = (installation: InstallationFixture): string => `${installation.agentId}:${installation.sourceId}`

const caption = (installation: InstallationFixture): string => {
  if (installation.isShadowed === true) return 'Not loaded — a later source holds this name'
  if (installation.identicalTo !== undefined) return `Identical to the ${installation.identicalTo} copy`
  if (installation.managed !== undefined) {
    return `Installed from ${installation.managed.origin} on ${installation.managed.installedOn}`
  }
  return installation.role === 'native' ? 'Native installation' : 'Compatibility source'
}

const captionDot = (installation: InstallationFixture): string => {
  if (installation.isShadowed === true) return 'bg-status-broken'
  if (installation.status === 'broken') return 'bg-status-broken'
  if (installation.status === 'drifted') return 'bg-status-drifted'
  return 'bg-status-ok-dot'
}

const openMenu = computed(() => store.openMenu)
const openInstallation = computed(() => openMenu.value?.installation ?? null)
const skillMenu = computed(() => store.openSkillMenu)

const isMenuOpen = (installation: InstallationFixture): boolean => openMenu.value?.installation === installation

/** The menu hangs from the button's trailing edge, so the last column never overflows. */
const openActions = (event: MouseEvent, installation: InstallationFixture): void => {
  if (!(event.currentTarget instanceof HTMLElement)) return
  const rect = event.currentTarget.getBoundingClientRect()
  store.toggleMenu(installation, rect.right, rect.bottom + 6)
}

const openSkillActions = (event: MouseEvent): void => {
  if (!(event.currentTarget instanceof HTMLElement)) return
  const rect = event.currentTarget.getBoundingClientRect()
  store.toggleSkillMenu(rect.right, rect.bottom + 6)
}

const clearSelection = (): void => {
  void router.replace({ name: 'skills' })
}

/**
 * The agent was chosen first. Both entry points open the same target list at
 * the control that carried the click, so the target a user picks reads the
 * same whether it came from the header or from an Installation card.
 */
const installIntoAnotherAgent = (): void => {
  const current = skill.value
  const anchor = skillMenu.value ?? openMenu.value
  if (current === undefined || anchor === null) return
  store.openInstallTargets({
    x: anchor.x,
    y: anchor.y,
    targets: copyTargets.value,
    resourceName: current.name,
    folder: current.folder,
    fileCount: current.fileCount,
    totalBytes: current.totalBytes,
  })
}

/**
 * Remove acts on the row the menu names, never on the skill as a whole. The
 * preview lists every path, the creator, and every other agent that reads the
 * folder before the destructive button is enabled.
 */
const remove = (): void => {
  const current = skill.value
  const installation = openInstallation.value
  if (current === undefined || installation === null) return
  store.openSheet({
    operation: 'remove',
    phase: 'preview',
    resourceName: current.name,
    agentId: installation.agentId,
    targetPath: installation.path,
    removePaths: removePathsFor(current.fileCount, installation.path),
    ...(installation.managed === undefined ? {} : { origin: installation.managed.origin }),
    otherReaders: otherReadersFor(installation.path, installation.agentId),
  })
}

// A menu opened against one skill must never act on another; the preview tab
// follows the skill rather than staying on a tab the new skill has no use for.
watch(
  () => route.fullPath,
  () => {
    previewTab.value = 'overview'
    store.closeMenu()
    store.closeSkillMenu()
  },
)
</script>
