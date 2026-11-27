<template>
  <article
    v-if="detail !== undefined && !isUnavailable"
    class="flex flex-col gap-(--ah-space-7) p-(--ah-space-7)"
    data-testid="skill-detail"
  >
    <header class="flex flex-col gap-(--ah-space-4)">
      <h2 class="text-title-2 text-text" data-testid="skill-detail-name">{{ detail.name }}</h2>
      <p
        class="flex flex-wrap items-center gap-(--ah-space-5) text-small text-text-subtle"
        data-testid="skill-detail-meta"
      >
        <span>{{ agentCount }}</span>
        <span>{{ fileCount }}</span>
        <span class="font-mono text-mono">{{ detail.primaryPath }}</span>
      </p>
      <p
        v-if="detail.description !== undefined"
        class="max-w-prose text-body text-text-muted"
        data-testid="skill-detail-description"
      >
        {{ detail.description }}
      </p>
    </header>

    <div
      v-if="detail.problem !== undefined"
      class="flex gap-(--ah-space-3) border border-border border-l-2 border-l-status-broken bg-surface p-(--ah-space-4) px-(--ah-space-5)"
      data-testid="skill-broken-notice"
    >
      <TriangleAlert class="mt-px size-(--ah-type-caption-size) shrink-0 text-status-broken" aria-hidden="true" />
      <p class="text-small text-text-muted">
        <span class="text-base-medium text-text">Broken.</span>
        {{ problemCopy(detail.problem) }}
      </p>
    </div>

    <section
      ref="installationsSection"
      class="flex flex-col gap-(--ah-space-3)"
      aria-labelledby="skill-installations-label"
    >
      <h3 id="skill-installations-label" class="text-caption uppercase tracking-overline text-text-subtle">
        Installations
      </h3>
      <table class="w-full border-collapse text-base" data-testid="skill-installations">
        <thead>
          <tr>
            <th
              class="px-(--ah-space-3) py-(--ah-space-2) text-left text-caption font-medium uppercase tracking-overline text-text-muted"
            >
              Agent
            </th>
            <th
              class="px-(--ah-space-3) py-(--ah-space-2) text-left text-caption font-medium uppercase tracking-overline text-text-muted"
            >
              Source
            </th>
            <th
              class="px-(--ah-space-3) py-(--ah-space-2) text-left text-caption font-medium uppercase tracking-overline text-text-muted"
            >
              Path
            </th>
            <th
              class="px-(--ah-space-3) py-(--ah-space-2) text-left text-caption font-medium uppercase tracking-overline text-text-muted"
            >
              Status
            </th>
            <th class="px-(--ah-space-3) py-(--ah-space-2)">
              <span class="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(installation, index) in detail.installations"
            :key="installation.key"
            class="border-t border-border align-top transition-colors"
            :class="{ 'bg-accent-tint': emphasized === installation.key }"
            :data-installation-index="index"
            data-testid="installation"
          >
            <td class="whitespace-nowrap px-(--ah-space-3) py-(--ah-space-3) text-base-medium text-text">
              {{ installation.agentName }}
            </td>
            <td class="px-(--ah-space-3) py-(--ah-space-3)">
              <span class="text-caption text-text-muted">{{ installation.role }}</span>
            </td>
            <td class="px-(--ah-space-3) py-(--ah-space-3)">
              <span class="block break-words font-mono text-mono text-text-subtle" data-testid="installation-path">
                {{ installation.path }}
              </span>
              <span
                v-if="installation.isShadowed"
                class="mt-(--ah-space-1) block text-caption text-text-subtle"
                data-testid="installation-caption-shadowed"
              >
                Not loaded — a later source holds this name
              </span>
              <span
                v-if="installation.identicalTo !== undefined"
                class="mt-(--ah-space-1) block text-caption text-text-subtle"
                data-testid="installation-caption-identical"
              >
                Identical to the {{ installation.identicalTo }} copy
              </span>
              <span
                v-if="installation.managed !== undefined"
                class="mt-(--ah-space-1) block text-caption text-text-subtle"
                data-testid="installation-caption-origin"
              >
                Installed from <span class="font-mono text-mono">{{ installation.managed.origin }}</span> on
                {{ installedOn(installation.managed.installedAt) }}
              </span>
            </td>
            <td class="px-(--ah-space-3) py-(--ah-space-3)" data-testid="installation-status">
              <SkillStatus :status="installation.status" />
            </td>
            <td class="whitespace-nowrap px-(--ah-space-3) py-(--ah-space-3)">
              <button
                type="button"
                class="flex size-(--ah-size-control-sm) items-center justify-center rounded-sm text-text-muted hover:bg-accent-tint"
                aria-haspopup="menu"
                :aria-expanded="menu?.installation.key === installation.key"
                :aria-label="`Actions for ${installation.agentName}`"
                data-testid="installation-actions"
                @click="openMenu($event, installation)"
              >
                ⋯
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <section class="flex flex-col gap-(--ah-space-3)" aria-labelledby="skill-files-label">
      <h3 id="skill-files-label" class="text-caption uppercase tracking-overline text-text-subtle">Files</h3>
      <div
        v-if="detail.files.length > 0"
        class="overflow-hidden border border-border bg-surface"
        data-testid="skill-files"
      >
        <div
          v-for="file in shownFiles"
          :key="file.path"
          class="flex h-(--ah-size-row-list) items-center gap-(--ah-space-4) border-b border-border px-(--ah-space-5) last:border-b-0 font-mono text-mono"
          data-testid="skill-file"
        >
          <span class="min-w-0 flex-1 truncate">{{ file.path }}</span>
          <span class="shrink-0 tabular-nums text-text-subtle">{{ formatBytes(file.size) }}</span>
        </div>
        <p
          v-if="hiddenFiles > 0"
          class="px-(--ah-space-5) py-(--ah-space-3) text-small text-text-subtle"
          data-testid="skill-files-more"
        >
          and {{ hiddenFiles }} more
        </p>
      </div>
      <p v-else class="text-small text-text-subtle">No files were listed.</p>
    </section>

    <details class="group border-t border-border pt-(--ah-space-5)" data-testid="skill-frontmatter">
      <summary class="flex cursor-pointer list-none items-center gap-(--ah-space-2)">
        <ChevronRight
          class="size-(--ah-size-control-sm) text-text-subtle transition-transform group-open:rotate-90"
          aria-hidden="true"
        />
        <span class="text-caption uppercase tracking-overline text-text-subtle">Frontmatter</span>
      </summary>
      <dl
        v-if="detail.frontmatter.length > 0"
        class="mt-(--ah-space-3) flex flex-col gap-y-(--ah-space-2) font-mono text-mono"
      >
        <div v-for="entry in detail.frontmatter" :key="entry.key" class="flex gap-(--ah-space-5)">
          <dt class="min-w-(--ah-size-key-column-width) shrink-0 text-text-subtle">{{ entry.key }}</dt>
          <dd class="min-w-0 break-words text-text">{{ entry.value }}</dd>
        </div>
      </dl>
      <p v-else class="mt-(--ah-space-3) text-small text-text-subtle">No frontmatter keys were read.</p>
    </details>

    <div v-if="menu !== null" class="fixed inset-0 z-20" data-testid="installation-menu-scrim" @click="closeMenu" />

    <div
      v-if="menu !== null"
      ref="menuPanel"
      class="fixed z-30 w-(--ah-size-popover-width) -translate-x-full rounded-xl border border-glass-hairline bg-glass-tint p-(--ah-space-3) shadow-popover backdrop-blur-(--ah-glass-blur) backdrop-saturate-(--ah-glass-saturate)"
      role="menu"
      aria-label="Installation actions"
      tabindex="-1"
      data-testid="installation-menu"
      :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
      @keydown.esc.stop.prevent="closeMenu"
    >
      <template v-if="menu.mode === 'actions'">
        <p
          class="px-(--ah-space-3) pt-(--ah-space-2) pb-(--ah-space-3) text-caption tracking-overline text-text-subtle uppercase"
        >
          {{ menu.installation.agentName }}
        </p>
        <RowHighlight role="presentation" surface-class="rounded-sm">
          <button
            type="button"
            role="menuitem"
            data-highlight-row
            class="flex w-full flex-col gap-(--ah-space-1) rounded-sm px-(--ah-space-3) py-(--ah-space-2) text-left text-base text-text"
            data-testid="installation-reveal"
            @click="revealInstallation"
          >
            Reveal in Finder
          </button>
          <button
            v-if="copyTargets.length > 0"
            type="button"
            role="menuitem"
            data-highlight-row
            class="flex w-full flex-col gap-(--ah-space-1) rounded-sm px-(--ah-space-3) py-(--ah-space-2) text-left text-base text-text"
            data-testid="installation-install-from"
            @click="showCopyTargets"
          >
            Install to another agent…
          </button>
          <button
            v-if="canRemove(menu.installation)"
            type="button"
            role="menuitem"
            data-highlight-row
            class="flex w-full flex-col gap-(--ah-space-1) rounded-sm px-(--ah-space-3) py-(--ah-space-2) text-left text-base text-status-broken"
            data-testid="installation-remove"
            @click="removeInstallation"
          >
            Remove…
          </button>
        </RowHighlight>
      </template>

      <template v-else>
        <p
          class="px-(--ah-space-3) pt-(--ah-space-2) pb-(--ah-space-3) text-caption tracking-overline text-text-subtle uppercase"
        >
          Install {{ detail.name }} into
        </p>
        <InstallTargetList :targets="copyTargets" test-id="installation-target" @select="copyTo" />
      </template>
    </div>
  </article>

  <SkillsPlaceholderView v-else-if="isUnavailable" />
  <NotFoundView v-else />
</template>

<script setup lang="ts">
import { ChevronRight, TriangleAlert } from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import type { InstallationRef } from '../../../shared/ipc/state'
import { normaliseResourceName } from '../../../shared/scan'
import { revealInFinder } from '../bridge/client'
import InstallTargetList from '../components/InstallTargetList/InstallTargetList.vue'
import SkillStatus from '../components/SkillStatus/SkillStatus.vue'
import RowHighlight from '../components/ui/RowHighlight/RowHighlight.vue'
import { useHighlight } from '../composables/useHighlight'
import { useProvidedWriteFlow } from '../composables/useWriteFlow'
import { deriveCopyTargets, type InstallTarget } from '../derive/install'
import { canRemoveInstallation } from '../derive/remove'
import { deriveSkillDetail, type SkillInstallationView } from '../derive/skills'
import { formatBytes } from '../derive/format'
import { problemCopy } from '../derive/problem-copy'
import { useAppStateStore } from '../stores/app-state'
import NotFoundView from './NotFoundView.vue'
import SkillsPlaceholderView from './SkillsPlaceholderView.vue'

// The route is the selection. The detail is derived from the same scan the list
// used, so a filter that hides the row cannot blank the pane, and nothing here
// renders the SKILL.md body (`docs/product/skills-ux.md`).
const store = useAppStateStore()
const route = useRoute()

const key = computed(() => normaliseResourceName(String(route.params.name ?? '')))
const detail = computed(() => deriveSkillDetail(store.state?.scan ?? null, key.value, store.state?.adapters ?? []))

// A selection with no inventory behind it has no Installation to explain; the
// pane says so rather than showing the previous inventory as if it were current.
const isUnavailable = computed(() => store.skills.kind !== 'rows')

const agentCount = computed(() => `${detail.value?.agents ?? 0} ${detail.value?.agents === 1 ? 'agent' : 'agents'}`)
const fileCount = computed(() => {
  const count = detail.value?.files.length ?? 0
  return `${count} ${count === 1 ? 'file' : 'files'}`
})

/** The detail draws this many files; the count says how many exist. */
const FILE_LIST_CAP = 100

const shownFiles = computed(() => (detail.value?.files ?? []).slice(0, FILE_LIST_CAP))
const hiddenFiles = computed(() => Math.max((detail.value?.files.length ?? 0) - FILE_LIST_CAP, 0))

const installedOn = (iso: string): string => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

// An attention link names the Installation that caused it: scroll it into view
// once and give it a brief emphasis. The query is evidence, not state.
const installationsSection = ref<HTMLElement | null>(null)
const { highlighted: emphasized, highlight } = useHighlight()

const emphasizeInstallation = async (): Promise<void> => {
  const agentId = route.query.agent
  const sourceId = route.query.source
  if (typeof agentId !== 'string' || typeof sourceId !== 'string') return

  const index = detail.value?.installations.findIndex(
    (installation) => installation.agentId === agentId && installation.sourceId === sourceId,
  )
  if (index === undefined || index < 0) return

  const installation = detail.value?.installations[index]
  if (installation === undefined) return

  await nextTick()
  const row = installationsSection.value?.querySelector<HTMLElement>(`[data-installation-index="${index}"]`) ?? null
  highlight(installation.key, row)
}

watch(() => [route.query.agent, route.query.source, detail.value?.key], emphasizeInstallation, { immediate: true })

// The row menu is the entry point `skills-ux.md` gives the copy variant: its
// source is the Installation named here, never a folder the renderer chose.
interface MenuState {
  readonly installation: SkillInstallationView
  readonly mode: 'actions' | 'targets'
  readonly x: number
  readonly y: number
}

const writeFlow = useProvidedWriteFlow()
const menu = ref<MenuState | null>(null)
const menuPanel = ref<HTMLElement | null>(null)

/** The popover's gap below the button it hangs from. */
const MENU_OFFSET_Y = 6

const copyTargets = computed<readonly InstallTarget[]>(() => {
  if (detail.value === undefined) return []
  return deriveCopyTargets(store.state?.adapters ?? [], store.state?.scan ?? null, detail.value.key)
})

const closeMenu = (): void => {
  menu.value = null
}

/** The menu hangs from the button's trailing edge, so the last column never overflows. */
const openMenu = (event: MouseEvent, installation: SkillInstallationView): void => {
  if (!(event.currentTarget instanceof HTMLElement)) return
  const rect = event.currentTarget.getBoundingClientRect()
  menu.value = {
    installation,
    mode: 'actions',
    x: rect.right,
    y: rect.bottom + MENU_OFFSET_Y,
  }
  void nextTick(() => menuPanel.value?.focus())
}

const showCopyTargets = (): void => {
  if (menu.value === null) return
  menu.value = { ...menu.value, mode: 'targets' }
}

/** The Installation the menu names, as the bridge names one: never a path. */
const installationRefOf = (installation: SkillInstallationView): InstallationRef | undefined =>
  detail.value === undefined
    ? undefined
    : { agentId: installation.agentId, sourceId: installation.sourceId, resourceName: detail.value.name }

const revealInstallation = (): void => {
  const current = menu.value
  if (current === null) return
  const installation = installationRefOf(current.installation)
  if (installation === undefined) return
  closeMenu()
  void revealInFinder({ kind: 'installation', ...installation })
}

/** The agent was chosen first; main resolves the Installation itself. */
const copyTo = (target: InstallTarget): void => {
  const current = menu.value
  if (current === null || !target.isAvailable) return
  const installation = installationRefOf(current.installation)
  if (installation === undefined) return
  closeMenu()
  void writeFlow.previewInstall(target.agentId, installation)
}

/** Remove acts on the row the menu names, never on the skill as a whole. */
const canRemove = (installation: SkillInstallationView): boolean =>
  canRemoveInstallation(store.state?.adapters ?? [], installation.agentId)

const removeInstallation = (): void => {
  const current = menu.value
  if (current === null) return
  const installation = installationRefOf(current.installation)
  if (installation === undefined) return
  closeMenu()
  void writeFlow.previewRemove(installation)
}

// A menu opened against one skill must never act on another.
watch(
  () => detail.value?.key,
  () => closeMenu(),
)
</script>
