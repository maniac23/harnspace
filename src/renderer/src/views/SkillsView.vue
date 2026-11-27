<template>
  <main class="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-canvas" data-testid="skills">
    <SkillSourceWarnings v-if="warnings.length > 0" :warnings="warnings" />

    <div class="flex min-h-0 flex-1">
      <section
        ref="listPane"
        class="flex w-list min-h-0 shrink-0 flex-col border-r border-border bg-surface"
        role="group"
        aria-label="Skills"
        tabindex="0"
        data-testid="skills-list"
      >
        <!-- The header never scrolls with the rows: the section title, the
             count, the one primary action, the search field and the chips stay
             put while the rows move (`docs/product/skills-ux.md`). -->
        <div class="shrink-0 px-5 pt-6 pb-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h1 class="truncate text-title-1 text-ink">Skills</h1>
            <div class="flex items-center gap-2">
              <span
                class="ds-tabular inline-flex h-6 items-center rounded-pill bg-canvas px-2.5 text-small text-ink-muted"
                data-testid="skills-count"
              >
                {{ countLabel }}
              </span>

              <span class="ds-no-drag relative inline-flex">
                <Button
                  variant="secondary"
                  size="md"
                  :disabled="!isInstallEnabled"
                  :title="installTitle"
                  aria-haspopup="menu"
                  :aria-expanded="pickerOpen"
                  data-testid="skills-install"
                  @click="togglePicker"
                  >Install skill…</Button
                >

                <div
                  v-if="pickerOpen"
                  class="fixed inset-0 z-20"
                  data-testid="install-targets-scrim"
                  @click="pickerOpen = false"
                />

                <div
                  v-if="pickerOpen"
                  class="absolute top-full right-0 z-30 mt-2 w-popover rounded-card border border-border bg-surface-raised p-3 shadow-popover"
                  role="menu"
                  aria-label="Install into an agent"
                  data-testid="install-targets"
                >
                  <p class="ds-overline px-3 pt-2 pb-3 text-ink-subtle">Install into</p>
                  <InstallTargetList :targets="targets" test-id="install-target" @select="chooseTarget" />
                </div>
              </span>
            </div>
          </div>

          <p class="mt-1 text-small text-ink-muted">Manage skills across your coding agents.</p>

          <div ref="filterWrap" class="mt-4">
            <SearchField
              v-model="filter"
              class="ds-no-drag"
              placeholder="Search skills…"
              shortcut="⌘F"
              data-testid="skills-filter"
            />
          </div>

          <!-- The status chips narrow the same rows the field searches. Each
               count is taken after the text filter, so a chip never promises a
               row the query hid, and neither filter touches the route. -->
          <div class="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
            <button
              v-for="entry in FACETS"
              :key="entry.id"
              type="button"
              class="ds-interactive inline-flex h-6 items-center gap-1.5 rounded-pill px-2.5 text-small font-medium"
              :class="facet === entry.id ? 'bg-accent text-on-accent' : 'bg-canvas text-ink-muted hover:bg-accent-tint'"
              :aria-pressed="facet === entry.id"
              :data-facet="entry.id"
              @click="facet = entry.id"
            >
              {{ entry.label }}
              <span class="ds-tabular">{{ facetCounts[entry.id] }}</span>
            </button>
          </div>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          <div
            v-if="store.isScanning"
            role="status"
            class="mb-2 flex flex-col gap-2 rounded-row bg-canvas px-3 py-2"
            data-testid="skills-scanning"
          >
            <p class="text-small text-ink-muted">
              <span class="font-medium text-ink">Scanning…</span>
              the list below is from the last completed scan.
            </p>
            <ProgressBar />
            <span class="truncate font-mono text-mono text-ink-subtle">{{ progressLabel }}</span>
          </div>

          <template v-if="surface.kind === 'rows'">
            <div
              v-if="visibleRows.length === 0"
              class="mx-1 flex flex-col items-start gap-2 rounded-row bg-canvas px-3 py-3"
              data-testid="skills-no-match"
            >
              <p class="text-small text-ink-muted">{{ noMatchCopy }}</p>
              <Button variant="ghost" size="sm" data-testid="skills-clear-filter" @click="resetNoMatch">
                {{ clearLabel }}
              </Button>
            </div>

            <RowHighlight v-else class="flex flex-col gap-0.5" data-testid="skills-rows">
              <RouterLink
                v-for="row in visibleRows"
                :key="row.key"
                :to="{ name: 'skill-detail', params: { name: row.key } }"
                :aria-current="row.key === selectedKey ? 'page' : undefined"
                data-highlight-row
                :data-skill-key="row.key"
                class="ds-interactive flex min-h-row-list items-center gap-3 rounded-row px-2 py-2"
                :class="{ 'bg-accent-tint': row.key === selectedKey }"
                data-testid="skill-row"
              >
                <IconTile size="md" tone="neutral">
                  <FileText :size="16" :stroke-width="1.5" aria-hidden="true" />
                </IconTile>

                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate text-base-medium text-ink" data-testid="skill-name">{{ row.name }}</span>
                  <span
                    v-if="row.description !== undefined"
                    class="truncate text-small text-ink-muted"
                    data-testid="skill-description"
                  >
                    {{ row.description }}
                  </span>
                </span>

                <SkillStatus :status="row.status" />
                <ChevronRight :size="14" :stroke-width="1.5" class="shrink-0 text-ink-subtle" aria-hidden="true" />
              </RouterLink>
            </RowHighlight>
          </template>

          <EmptyState
            v-else-if="surface.kind === 'no-scan' && !store.isScanning"
            class="mx-1"
            data-testid="skills-no-scan"
          >
            <template #icon>
              <Search :size="24" :stroke-width="1.5" aria-hidden="true" />
            </template>
            <template #title>No scan yet</template>
            <template #description>Nothing has been read yet. The first scan fills this list in.</template>
            <template #action>
              <Button variant="secondary" size="sm" data-testid="skills-rescan" @click="rescan">Rescan</Button>
            </template>
          </EmptyState>

          <EmptyState v-else-if="surface.kind === 'no-agents'" class="mx-1" data-testid="skills-no-agents">
            <template #icon>
              <Search :size="24" :stroke-width="1.5" aria-hidden="true" />
            </template>
            <template #title>No agents are selected</template>
            <template #description>
              Nothing is being read. Select at least one agent, and the next scan fills this list in.
            </template>
            <template #action>
              <Button as-child variant="secondary" size="sm">
                <RouterLink to="/settings/agents">Settings → Agents</RouterLink>
              </Button>
            </template>
          </EmptyState>

          <EmptyState v-else-if="surface.kind === 'empty'" class="mx-1" data-testid="skills-empty">
            <template #icon>
              <Search :size="24" :stroke-width="1.5" aria-hidden="true" />
            </template>
            <template #title>No skills found</template>
            <template #description>
              <span>No skills were found in the skill folders the selected agents read on this Mac:</span>
              <span class="mt-2 flex flex-col gap-y-0.5 font-mono text-mono text-ink-subtle">
                <span v-for="folder in skillFolders" :key="folder">{{ folder }}</span>
              </span>
            </template>
            <template #action>
              <Button variant="secondary" size="sm" data-testid="skills-rescan" @click="rescan">Rescan</Button>
            </template>
          </EmptyState>

          <div
            v-else-if="surface.kind === 'error'"
            class="mx-1 flex flex-col gap-3 rounded-card border border-border bg-surface px-6 py-6"
            data-testid="skills-empty"
          >
            <h2 class="text-title-3 text-ink">No skills found</h2>
            <p class="text-base text-ink-muted">No skill folders could be read, so this list is incomplete.</p>
            <div class="flex flex-col gap-2">
              <SkillSourceCard v-for="source in surface.sources" :key="sourceKey(source)" :source="source" />
            </div>
            <Button variant="secondary" size="sm" class="self-start" data-testid="skills-rescan" @click="rescan"
              >Rescan</Button
            >
          </div>
        </div>
      </section>

      <section
        ref="detailPane"
        class="min-w-0 flex-1 overflow-y-auto bg-surface"
        tabindex="-1"
        aria-label="Skill detail"
        data-testid="skills-detail-pane"
      >
        <RouterView />
      </section>
    </div>

    <WriteSheet
      v-if="sheet !== null"
      :sheet="sheet"
      @close="close"
      @execute="execute"
      @preview-again="previewAgain"
      @reveal="revealSource"
      @reveal-backup="revealBackup"
    />
  </main>
</template>

<script setup lang="ts">
import { ChevronRight, FileText, Search } from '@lucide/vue'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'

import { nativeSkillSource } from '../../../shared/adapters/source'
import { normaliseResourceName } from '../../../shared/scan'
import type { ConflictCode } from '../../../shared/write'
import { revealInFinder } from '../bridge/client'
import InstallTargetList from '../components/InstallTargetList/InstallTargetList.vue'
import SkillSourceCard from '../components/SkillSourceCard/SkillSourceCard.vue'
import SkillSourceWarnings from '../components/SkillSourceWarnings/SkillSourceWarnings.vue'
import SkillStatus from '../components/SkillStatus/SkillStatus.vue'
import WriteSheet from '../components/WriteSheet/WriteSheet.vue'
import Button from '../components/ui/Button/Button.vue'
import EmptyState from '../components/ui/EmptyState/EmptyState.vue'
import IconTile from '../components/ui/IconTile/IconTile.vue'
import ProgressBar from '../components/ui/ProgressBar/ProgressBar.vue'
import RowHighlight from '../components/ui/RowHighlight/RowHighlight.vue'
import SearchField from '../components/ui/SearchField/SearchField.vue'
import { provideWriteFlow } from '../composables/useWriteFlow'
import { agentDisplayName } from '../derive/agents'
import type { InstallTarget } from '../derive/install'
import {
  countFacets,
  matchesFacet,
  STATUS_FACET_LABELS,
  STATUS_FACETS,
  type SkillRow,
  type SkillSource,
  type StatusFacet,
} from '../derive/skills'
import { useAppStateStore } from '../stores/app-state'

// The section is a fixed-width list column and a detail pane; the route is the
// selection, while the filter and the status facet are view state, so neither
// can move the route or blank the detail (`docs/product/skills-ux.md`). Install
// is the section's one primary action: the agent is chosen first, the folder
// picker runs inside main, and the sheet shows the plan execution consumes
// unchanged.
const store = useAppStateStore()
const route = useRoute()
const router = useRouter()
const { sheet, targets, canInstall, isOpen, previewInstall, execute, previewAgain, close } = provideWriteFlow()

const pickerOpen = ref(false)

const surface = computed(() => store.skills)
const warnings = computed(() =>
  surface.value.kind === 'rows' || surface.value.kind === 'empty' || surface.value.kind === 'error'
    ? surface.value.warnings
    : [],
)
const rows = computed<readonly SkillRow[]>(() => (surface.value.kind === 'rows' ? surface.value.rows : []))

const filter = ref('')
const facet = ref<StatusFacet>('all')
const listPane = ref<HTMLElement | null>(null)
const detailPane = ref<HTMLElement | null>(null)
const filterWrap = ref<HTMLElement | null>(null)

const FACETS = STATUS_FACETS.map((id) => ({ id, label: STATUS_FACET_LABELS[id] }))

const query = computed(() => filter.value.trim().toLowerCase())

/** The one order: the row key is already the casefolded normalised name. */
const textRows = computed(() => {
  if (query.value === '') return rows.value
  return rows.value.filter(
    (row) => row.key.includes(query.value) || (row.description?.toLowerCase().includes(query.value) ?? false),
  )
})

const facetCounts = computed(() => countFacets(textRows.value))
const visibleRows = computed(() => textRows.value.filter((row) => matchesFacet(row.status, facet.value)))

const countLabel = computed(() => `${rows.value.length} ${rows.value.length === 1 ? 'skill' : 'skills'}`)

const selectedKey = computed(() => {
  const name = route.params.name
  return typeof name === 'string' && name !== '' ? normaliseResourceName(name) : null
})

const hasSelectedAgents = computed(() => (store.state?.settings.agentSelection.length ?? 0) > 0)
const isInstallEnabled = computed(() => canInstall.value && hasSelectedAgents.value)

const installTitle = computed(() => {
  if (isInstallEnabled.value) return 'Choose an agent to install into'
  if (!hasSelectedAgents.value) return 'Select at least one agent in Settings → Agents to install a skill'
  return 'No selected agent can receive a skill right now'
})

const skillFolders = computed(() =>
  (store.state?.adapters ?? []).flatMap((adapter) => {
    const source = nativeSkillSource(adapter)
    return source === undefined ? [] : [source.path]
  }),
)

const noMatchCopy = computed(() => {
  if (query.value !== '') return `No skills match “${filter.value.trim()}”.`
  return `No ${STATUS_FACET_LABELS[facet.value].toLowerCase()} skills.`
})

const clearLabel = computed(() => (query.value === '' ? 'Show all' : 'Clear the filter'))

const progressLabel = computed(() => {
  const progress = store.scanProgress
  if (progress === null) return ''
  return `${agentDisplayName(store.state?.adapters ?? [], progress.agentId)} · ${progress.sourceId}`
})

const sourceKey = (source: SkillSource): string => `${source.agentId}:${source.sourceId}`

const searchInput = (): HTMLInputElement | null => filterWrap.value?.querySelector('input') ?? null

const select = (key: string): void => {
  listPane.value?.focus()
  void router.replace({ name: 'skill-detail', params: { name: key } })
}

/** Arrow keys move the selection and replace the route, so history never fills. */
const moveSelection = (delta: 1 | -1): void => {
  if (visibleRows.value.length === 0) return

  const current = visibleRows.value.findIndex((row) => row.key === selectedKey.value)
  if (current === -1) {
    select(visibleRows.value[delta === 1 ? 0 : visibleRows.value.length - 1]?.key ?? '')
    return
  }

  const next = Math.min(Math.max(current + delta, 0), visibleRows.value.length - 1)
  select(visibleRows.value[next]?.key ?? '')
}

/** Esc on the field clears both filters and leaves the field. */
const clearFilter = (): void => {
  filter.value = ''
  facet.value = 'all'
  searchInput()?.blur()
}

/** `Show all` is the chip-only no-match action; it leaves a text query alone. */
const resetNoMatch = (): void => {
  if (query.value === '') facet.value = 'all'
  else clearFilter()
}

const rescan = (): void => {
  void store.startScan()
}

const togglePicker = (): void => {
  if (!isInstallEnabled.value) return
  pickerOpen.value = !pickerOpen.value
}

const chooseTarget = (target: InstallTarget): void => {
  if (!target.isAvailable) return
  pickerOpen.value = false
  void previewInstall(target.agentId)
}

/** A conflict on the source side belongs to the Installation a copy came from. */
const isSourceConflict = (code: ConflictCode): boolean =>
  code === 'source-absent' ||
  code === 'source-not-directory' ||
  code === 'source-unreadable' ||
  code === 'escaping-symlink'

/**
 * A blocked plan offers Reveal. A copy that could not read its Installation
 * reveals that Installation. A remove reveals the row it named unless the row
 * itself is gone, in which case the folder is the only thing left to show.
 */
const revealSource = (): void => {
  const current = sheet.value
  if (current === null || !('plan' in current) || current.plan === undefined) return

  if (
    current.request.operation === 'install' &&
    current.request.from !== undefined &&
    current.plan.conflicts.some((conflict) => isSourceConflict(conflict.code))
  ) {
    void revealInFinder({ kind: 'installation', ...current.request.from })
    return
  }

  if (
    current.request.operation === 'remove' &&
    !current.plan.conflicts.some((conflict) => conflict.code === 'target-absent')
  ) {
    void revealInFinder({ kind: 'installation', ...current.request.installation })
    return
  }

  void revealInFinder({
    kind: 'source',
    agentId: current.plan.agentId,
    sourceId: current.plan.sourceId,
  })
}

const revealBackup = (backupId: string): void => {
  void revealInFinder({ kind: 'backup', backupId })
}

const focusDetail = (): void => {
  detailPane.value?.focus()
}

const isListTarget = (target: EventTarget | null): boolean =>
  target instanceof Node && listPane.value !== null && listPane.value.contains(target)

const onKeydown = (event: KeyboardEvent): void => {
  // The sheet owns the keyboard while it is open: ⌘F, arrows and Esc all mean
  // something different inside it (`skills-ux.md`, Keyboard).
  if (isOpen.value) return

  // Esc is contextual: while the agent popover is open it closes that and
  // nothing else.
  if (pickerOpen.value && event.key === 'Escape') {
    event.preventDefault()
    pickerOpen.value = false
    return
  }

  if (event.metaKey && event.key.toLowerCase() === 'f') {
    event.preventDefault()
    searchInput()?.focus()
    searchInput()?.select()
    return
  }

  if (event.key === 'Escape') {
    if (event.target instanceof HTMLElement && event.target === searchInput()) {
      event.preventDefault()
      clearFilter()
      return
    }
    if (selectedKey.value !== null) {
      event.preventDefault()
      void router.replace({ name: 'skills' })
    }
    return
  }

  // The arrow keys and Return belong to the list while it holds focus; the
  // detail pane keeps its own arrow-key scrolling (`skills-ux.md`).
  if (!isListTarget(event.target)) return

  if (event.key === 'Enter') {
    // A row is a link, so Enter on the row follows it; Return on the list
    // itself hands the keyboard to the pane the row selected.
    if (event.target === listPane.value) {
      event.preventDefault()
      focusDetail()
    }
    return
  }

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    moveSelection(event.key === 'ArrowDown' ? 1 : -1)
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>
