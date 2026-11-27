<template>
  <main class="flex h-screen flex-col overflow-hidden bg-canvas" data-testid="skills">
    <header
      class="flex h-(--ah-size-toolbar) shrink-0 items-center gap-(--ah-space-5) border-b border-border bg-canvas px-(--ah-space-6)"
    >
      <h1 class="shrink-0 text-title-3 text-text">Skills</h1>
      <span class="min-w-(--ah-space-5) flex-1" />
      <p class="truncate text-small text-text-subtle" data-testid="skills-freshness">{{ freshness }}</p>
      <input
        ref="filterInput"
        v-model="filter"
        type="search"
        class="h-(--ah-size-control-md) w-(--ah-size-filter-width) shrink-0 rounded-md border border-border-control bg-surface px-(--ah-space-4) text-base text-text placeholder:text-text-subtle"
        placeholder="Filter skills"
        aria-label="Filter skills"
        autocomplete="off"
        data-testid="skills-filter"
      />

      <div class="relative flex shrink-0 items-center">
        <Button
          size="md"
          :disabled="!canInstall"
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
          class="absolute top-full right-0 z-30 mt-(--ah-space-2) w-(--ah-size-popover-width) rounded-xl border border-glass-hairline bg-glass-tint p-(--ah-space-3) shadow-popover backdrop-blur-(--ah-glass-blur) backdrop-saturate-(--ah-glass-saturate)"
          role="menu"
          aria-label="Install into an agent"
          data-testid="install-targets"
        >
          <p
            class="px-(--ah-space-3) pt-(--ah-space-2) pb-(--ah-space-3) text-caption tracking-overline text-text-subtle uppercase"
          >
            Install into
          </p>
          <InstallTargetList :targets="targets" test-id="install-target" @select="chooseTarget" />
        </div>
      </div>
    </header>

    <SkillSourceWarnings v-if="warnings.length > 0" :warnings="warnings" />

    <div class="flex min-h-0 flex-1">
      <section
        ref="listPane"
        class="flex w-(--ah-size-list-width) shrink-0 flex-col overflow-y-auto border-r border-border bg-surface"
        role="group"
        aria-label="Skills"
        tabindex="0"
        data-testid="skills-list"
      >
        <div
          v-if="store.isScanning"
          class="flex flex-col gap-(--ah-space-4) border-b border-border px-(--ah-space-5) py-(--ah-space-4)"
          data-testid="skills-scanning"
        >
          <span class="text-small text-text-muted">Scanning…</span>
          <span class="h-(--ah-space-1) w-full animate-pulse rounded-pill bg-accent" aria-hidden="true" />
          <span class="truncate font-mono text-mono text-text-subtle">{{ progressLabel }}</span>
        </div>

        <template v-if="surface.kind === 'rows'">
          <p
            v-if="visibleRows.length === 0"
            class="flex flex-col items-start gap-(--ah-space-4) px-(--ah-space-5) py-(--ah-space-5)"
            data-testid="skills-no-match"
          >
            <span class="text-small text-text-muted">No skills match “{{ filter.trim() }}”.</span>
            <Button variant="ghost" size="sm" data-testid="skills-clear-filter" @click="clearFilter"
              >Clear the filter</Button
            >
          </p>

          <RowHighlight v-if="visibleRows.length > 0" surface-class="rounded-none" role="listbox" aria-label="Skills">
            <div
              v-for="row in visibleRows"
              :key="row.key"
              role="option"
              :aria-selected="row.key === selectedKey"
              data-highlight-row
              class="flex h-(--ah-size-row-list) shrink-0 items-center gap-(--ah-space-4) px-(--ah-space-5) transition-colors"
              :class="{ 'bg-accent-tint': row.key === selectedKey }"
              data-testid="skill-row"
              :data-skill-key="row.key"
              @click="select(row.key)"
            >
              <span class="flex min-w-0 flex-1 items-baseline gap-(--ah-space-4)">
                <span class="max-w-3/5 truncate text-base-medium text-text" data-testid="skill-name">{{
                  row.name
                }}</span>
                <span
                  v-if="row.description !== undefined"
                  class="min-w-0 flex-1 truncate text-small text-text-muted"
                  data-testid="skill-description"
                >
                  {{ row.description }}
                </span>
              </span>
              <SkillStatus :status="row.status" />
            </div>
          </RowHighlight>
        </template>

        <div
          v-else-if="surface.kind === 'no-scan' && !store.isScanning"
          class="flex flex-col items-start gap-(--ah-space-4) px-(--ah-space-5) py-(--ah-space-5)"
          data-testid="skills-no-scan"
        >
          <span class="text-small text-text-muted">No scan has finished yet, so there is nothing to list.</span>
          <Button variant="outline" size="sm" data-testid="skills-rescan" @click="rescan">Rescan</Button>
        </div>

        <div
          v-else-if="surface.kind === 'no-agents'"
          class="flex flex-col items-start gap-(--ah-space-4) px-(--ah-space-5) py-(--ah-space-5)"
          data-testid="skills-no-agents"
        >
          <span class="text-small text-text-muted">
            No agents are selected, so nothing was read. Select at least one agent in Settings → Agents.
          </span>
        </div>

        <div
          v-else-if="surface.kind === 'empty' || surface.kind === 'error'"
          class="flex flex-col gap-(--ah-space-5) px-(--ah-space-5) py-(--ah-space-5)"
          data-testid="skills-empty"
        >
          <div class="flex flex-col gap-(--ah-space-3)">
            <h2 class="text-title-3 text-text">No skills found</h2>
            <p class="text-small text-text-muted">
              {{
                surface.kind === 'error'
                  ? 'No skill folders could be read, so this list is incomplete.'
                  : 'No skills were found in the skill folders the selected agents read on this Mac:'
              }}
            </p>
          </div>
          <div v-if="surface.kind === 'empty'" class="flex flex-col gap-(--ah-space-4)">
            <SkillSourceCard v-for="source in surface.sources" :key="sourceKey(source)" :source="source" />
          </div>
          <Button variant="outline" size="sm" class="self-start" data-testid="skills-rescan" @click="rescan"
            >Rescan</Button
          >
        </div>
      </section>

      <section
        ref="detailPane"
        class="min-w-0 flex-1 overflow-y-auto"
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
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'

import { normaliseResourceName } from '../../../shared/scan'
import type { ConflictCode } from '../../../shared/write'
import { revealInFinder } from '../bridge/client'
import InstallTargetList from '../components/InstallTargetList/InstallTargetList.vue'
import WriteSheet from '../components/WriteSheet/WriteSheet.vue'
import SkillSourceCard from '../components/SkillSourceCard/SkillSourceCard.vue'
import SkillSourceWarnings from '../components/SkillSourceWarnings/SkillSourceWarnings.vue'
import SkillStatus from '../components/SkillStatus/SkillStatus.vue'
import Button from '../components/ui/Button/Button.vue'
import RowHighlight from '../components/ui/RowHighlight/RowHighlight.vue'
import { provideWriteFlow } from '../composables/useWriteFlow'
import { useScanFreshness } from '../composables/useScanFreshness'
import { agentDisplayName } from '../derive/agents'
import type { InstallTarget } from '../derive/install'
import type { SkillRow, SkillSource } from '../derive/skills'
import { useAppStateStore } from '../stores/app-state'

// The section is a toolbar, a fixed-width list and a detail pane; the route is
// the selection, the filter is view state, and neither pane scrolls the other
// (`docs/product/skills-ux.md`). Install is the section's one primary action:
// the agent is chosen first, the folder picker runs inside main, and the sheet
// shows the plan that execution consumes unchanged.
const store = useAppStateStore()
const route = useRoute()
const router = useRouter()
const freshness = useScanFreshness()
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
const filterInput = ref<HTMLInputElement | null>(null)
const listPane = ref<HTMLElement | null>(null)
const detailPane = ref<HTMLElement | null>(null)

const query = computed(() => filter.value.trim().toLowerCase())
const visibleRows = computed(() => {
  if (query.value === '') return rows.value
  return rows.value.filter(
    (row) =>
      row.name.toLowerCase().includes(query.value) ||
      (row.description !== undefined && row.description.toLowerCase().includes(query.value)),
  )
})

const selectedKey = computed(() => {
  const name = route.params.name
  return typeof name === 'string' && name !== '' ? normaliseResourceName(name) : null
})

const progressLabel = computed(() => {
  const progress = store.scanProgress
  if (progress === null) return ''
  return `${agentDisplayName(store.state?.adapters ?? [], progress.agentId)} · ${progress.sourceId}`
})

const sourceKey = (source: SkillSource): string => `${source.agentId}:${source.sourceId}`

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

const clearFilter = (): void => {
  filter.value = ''
  filterInput.value?.blur()
}

const rescan = (): void => {
  void store.startScan()
}

const togglePicker = (): void => {
  if (!canInstall.value) return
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
    filterInput.value?.focus()
    filterInput.value?.select()
    return
  }

  if (event.key === 'Escape') {
    if (event.target instanceof HTMLElement && event.target === filterInput.value) {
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
    event.preventDefault()
    focusDetail()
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
