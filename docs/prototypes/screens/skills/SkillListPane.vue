<template>
  <div class="flex min-h-0 w-list shrink-0 flex-col border-r border-border bg-surface" aria-label="Skills" data-testid="skills-list">
    <div class="shrink-0 px-5 pt-6 pb-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2">
          <!-- The rail has no toggle of its own; the page header used to carry
               this control. With the header gone, it sits beside the section
               title and appears only while the sidebar is collapsed. -->
          <button
            v-if="!isContentShown"
            type="button"
            class="ds-interactive grid size-8 shrink-0 place-items-center rounded-row text-ink-muted hover:bg-accent-tint hover:text-ink [-webkit-app-region:no-drag]"
            aria-label="Show sidebar"
            title="Show sidebar — ⌘\"
            data-testid="sidebar-toggle"
            @click="toggle"
          >
            <SidebarToggleIcon is-collapsed />
          </button>
          <h1 class="truncate text-title-1 text-ink">Skills</h1>
        </div>
        <div class="flex items-center gap-2">
          <span class="ds-tabular inline-flex h-6 items-center rounded-pill bg-canvas px-2.5 text-small text-ink-muted">
            {{ skillCountLabel }}
          </span>
          <span ref="installWrap" class="inline-flex">
            <Button
              variant="secondary"
              size="md"
              :disabled="!canInstall"
              :title="INSTALL_TITLE"
              data-testid="skills-install"
              @click="install"
            >
              Install skill…
            </Button>
          </span>
        </div>
      </div>

      <p class="mt-1 text-small text-ink-muted">Manage skills across your coding agents.</p>

      <div ref="filterWrap" class="mt-4">
        <SearchField v-model="store.filter" placeholder="Search skills…" shortcut="⌘F" data-testid="skills-filter" />
      </div>

      <!-- The status facet is the list's second filter: it narrows the same
           rows the field searches, without touching the route. -->
      <div class="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
        <button
          v-for="entry in FACETS"
          :key="entry.id"
          type="button"
          class="ds-interactive inline-flex h-6 items-center gap-1.5 rounded-pill px-2.5 text-small font-medium"
          :class="entry.id === store.facet ? 'bg-accent text-on-accent' : 'bg-canvas text-ink-muted hover:bg-accent-tint'"
          :aria-pressed="entry.id === store.facet"
          :data-facet="entry.id"
          @click="store.facet = entry.id"
        >
          {{ entry.label }}
          <span class="ds-tabular">{{ facetCounts[entry.id] }}</span>
        </button>
      </div>
    </div>

    <div ref="rowsArea" class="min-h-0 flex-1 overflow-y-auto px-2 pb-3" @keydown="onKeydown">
      <div
        v-if="facts.list === 'scanning'"
        role="status"
        class="mb-2 flex flex-col gap-2 rounded-row bg-canvas px-3 py-2"
        data-testid="skills-scanning"
      >
        <p class="text-small text-ink-muted">
          <span class="font-medium text-ink">Scanning…</span>
          the list below is from the last completed scan.
        </p>
        <!-- No shipping indeterminate indicator exists: this is SkillsView's
             2px pulsing bar, copied so the state can be judged. A Progress
             component is a recorded component gap, not this page's to invent. -->
        <span class="h-0.5 w-full animate-pulse rounded-pill bg-accent" aria-hidden="true" />
        <span class="truncate font-mono text-mono text-ink-subtle">{{ facts.progressLabel }}</span>
      </div>

      <EmptyState v-if="emptyList !== null" class="mx-1" data-testid="skills-empty-list">
        <template #icon>
          <Search :size="24" :stroke-width="1.5" aria-hidden="true" />
        </template>
        <template #title>{{ emptyList.title }}</template>
        <template #description>
          <span>{{ emptyList.description }}</span>
          <span
            v-if="emptyList.folders !== undefined"
            class="mt-2 flex flex-col gap-y-0.5 font-mono text-mono text-ink-subtle"
          >
            <span v-for="folder in emptyList.folders" :key="folder">{{ folder }}</span>
          </span>
        </template>
        <template #action>
          <Button v-if="emptyList.action.to !== undefined" as-child variant="secondary" size="sm">
            <RouterLink :to="emptyList.action.to">{{ emptyList.action.label }}</RouterLink>
          </Button>
          <Button v-else variant="secondary" size="sm" :title="RESCAN_TITLE">{{ emptyList.action.label }}</Button>
        </template>
      </EmptyState>

      <div
        v-else-if="visibleRows.length === 0"
        class="mx-1 flex flex-col items-start gap-2 rounded-row bg-canvas px-3 py-3"
        data-testid="skills-no-match"
      >
        <p class="text-small text-ink-muted">{{ noMatchCopy }}</p>
        <Button variant="ghost" size="sm" data-testid="skills-clear-filter" @click="clearFilter">
          {{ clearLabel }}
        </Button>
      </div>

      <RowHighlight v-else class="flex flex-col gap-0.5" data-testid="skills-rows">
        <!-- `ListRow` cannot express this row: its name and description are two
             flex items that shrink together, so a long description takes a
             name such as `code-review` down to `co…`. The same typography,
             spacing, status and link semantics are composed here with a fixed
             name share; a selected/name-share treatment for `ListRow` is a
             recorded component gap, not this page's to invent. -->
        <RouterLink
          v-for="skill in visibleRows"
          :key="skill.key"
          :to="{ name: 'skill', params: { name: skill.key } }"
          data-highlight-row
          :data-skill-key="skill.key"
          class="ds-interactive flex min-h-row-list items-center gap-3 rounded-row px-2 py-2 aria-[current=page]:bg-accent-tint"
          @click="closeMenus"
        >
          <IconTile size="md" tone="neutral">
            <SkillGlyph :icon="skill.icon" :size="16" />
          </IconTile>

          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-base-medium text-ink">{{ skill.name }}</span>
            <span v-if="skill.description !== undefined" class="truncate text-small text-ink-muted">
              {{ skill.description }}
            </span>
          </span>

          <StatusChip :status="summaryStatus(skill)" />
          <ChevronRight :size="14" :stroke-width="1.5" class="shrink-0 text-ink-subtle" aria-hidden="true" />
        </RouterLink>
      </RowHighlight>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ChevronRight, Search } from '@lucide/vue'
import { storeToRefs } from 'pinia'
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import Button from '@/components/ui/Button/Button.vue'
import EmptyState from '@/components/ui/EmptyState/EmptyState.vue'
import IconTile from '@/components/ui/IconTile/IconTile.vue'
import RowHighlight from '@/components/ui/RowHighlight/RowHighlight.vue'
import SearchField from '@/components/ui/SearchField/SearchField.vue'
import SidebarToggleIcon from '@/components/ui/SidebarToggleIcon/SidebarToggleIcon.vue'
import { useSidebarStore } from '@/stores/sidebar'

import { RESCAN_TITLE } from '../shared/no-ops'
import { normaliseResourceName } from '../../../../src/shared/scan'
import { INSTALL_TARGETS, summaryStatus, type SkillFixture } from './fixtures'
import SkillGlyph from './SkillGlyph.vue'
import StatusChip from '../shared/StatusChip.vue'
import { STATUS_FACETS, useSkillsPrototypeStore, type StatusFacet } from './store'
import { NEW_SKILL } from './views'

/**
 * The list column: the section title, the text field, the status chips, then
 * the rows or the one block that explains why there are none. It is a fixed
 * width and the split does not resize; the list and the detail scroll
 * independently (`docs/product/skills-ux.md`).
 *
 * A row is a `RouterLink` — the selection is the route — while an arrow key
 * moves the selection with `replace`, so held arrows never fill history nobody
 * can see. The row's text is the glyph, name, inline description, the Skill
 * status summary and a chevron; the detail breaks the summary down.
 */
const store = useSkillsPrototypeStore()
const route = useRoute()
const router = useRouter()

const sidebar = useSidebarStore()
const { isContentShown } = storeToRefs(sidebar)
const { toggle } = sidebar

const emit = defineEmits<{ focusDetail: [] }>()

const facts = computed(() => store.facts)
const emptyList = computed(() => facts.value.emptyList ?? null)
const canInstall = computed(() => facts.value.canInstall)

const installWrap = ref<HTMLElement | null>(null)
const filterWrap = ref<HTMLElement | null>(null)
const rowsArea = ref<HTMLElement | null>(null)

const query = computed(() => store.filter.trim().toLowerCase())

const FACET_LABELS = {
  all: 'All',
  managed: 'Managed',
  detected: 'Detected',
  issues: 'Issues',
} as const satisfies Record<StatusFacet, string>

const FACETS = STATUS_FACETS.map((id) => ({ id, label: FACET_LABELS[id] }))

const INSTALL_TITLE =
  'Install skill… — choose an agent; this prototype skips the folder picker and previews a folder called terraform-plan'

const skillCountLabel = computed(() => {
  const count = store.inventory.length
  return `${count} ${count === 1 ? 'skill' : 'skills'}`
})

/** The list's one order, filtered over the name and the description. */
const textRows = computed<readonly SkillFixture[]>(() => {
  if (query.value === '') return store.inventory
  return store.inventory.filter(
    (skill) =>
      skill.key.includes(query.value) ||
      (skill.description !== undefined && skill.description.toLowerCase().includes(query.value)),
  )
})

/** Each chip counts what selecting it would show, so a count never promises a row the query hid. */
const facetCounts = computed<Readonly<Record<StatusFacet, number>>>(() => ({
  all: textRows.value.length,
  managed: textRows.value.filter((skill) => summaryStatus(skill) === 'managed').length,
  detected: textRows.value.filter((skill) => summaryStatus(skill) === 'detected').length,
  issues: textRows.value.filter((skill) => {
    const status = summaryStatus(skill)
    return status === 'drifted' || status === 'broken'
  }).length,
}))

const visibleRows = computed<readonly SkillFixture[]>(() => textRows.value.filter(store.matchesStatus))

const selectedKey = computed(() => {
  const name = route.params.name
  return typeof name === 'string' && name !== '' ? normaliseResourceName(name) : null
})

const noMatchCopy = computed(() => {
  if (query.value !== '') return `No skills match “${store.filter.trim()}”.`
  const label = FACETS.find((entry) => entry.id === store.facet)?.label ?? ''
  return `No ${label.toLowerCase()} skills.`
})

const clearLabel = computed(() => (query.value === '' ? 'Show all' : 'Clear the filter'))

const rowFor = (key: string): HTMLElement | undefined =>
  [...(rowsArea.value?.querySelectorAll<HTMLElement>('[data-skill-key]') ?? [])].find(
    (element) => element.dataset.skillKey === key,
  )

/** The first `↓` selects the first row; the ends clamp rather than wrap. */
const moveSelection = (delta: 1 | -1): void => {
  const rows = visibleRows.value
  if (rows.length === 0) return

  const current = rows.findIndex((skill) => skill.key === selectedKey.value)
  const nextIndex =
    current === -1
      ? delta === 1
        ? 0
        : rows.length - 1
      : Math.min(Math.max(current + delta, 0), rows.length - 1)
  const next = rows[nextIndex]
  if (next === undefined) return

  void router.replace({ name: 'skill', params: { name: next.key } })
  void nextTick(() => rowFor(next.key)?.focus())
}

const onKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'Enter') {
    // `Return` hands the pane over for scrolling and reading (`skills-ux.md`).
    event.preventDefault()
    emit('focusDetail')
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  moveSelection(event.key === 'ArrowDown' ? 1 : -1)
}

const clearFilter = (): void => {
  store.clearFilter()
  // The button that carried the click is gone once the rows return; the field
  // is the one place that still exists and is what a keyboard user types in.
  void nextTick(() => filterWrap.value?.querySelector<HTMLInputElement>('input')?.focus())
}

const closeMenus = (): void => {
  store.closeMenu()
  store.closeSkillMenu()
}

/**
 * Step one is the agent, not the folder: the preview explains the folder each
 * agent would receive. The prototype skips the picker, so the chosen agent
 * previews a fixed new skill (`skills-ux.md`, Install).
 */
const install = (): void => {
  const rect = installWrap.value?.getBoundingClientRect()
  if (rect === undefined) return
  store.openInstallTargets({
    x: rect.right,
    y: rect.bottom + 6,
    targets: INSTALL_TARGETS,
    resourceName: NEW_SKILL.name,
    folder: NEW_SKILL.folder,
    fileCount: NEW_SKILL.fileCount,
    totalBytes: NEW_SKILL.totalBytes,
  })
}

// The bar reaches the popover the same way the button does, from the control
// it belongs to rather than a coordinate kept in the state table. The request
// is a counter, so choosing the same state twice re-opens it.
watch(
  () => store.installTargetsRequest,
  () => void nextTick(install),
)
</script>
