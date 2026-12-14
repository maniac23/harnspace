<template>
  <div v-if="detail !== undefined && !isUnavailable" class="relative" data-testid="skill-detail">
    <article class="flex w-full flex-col gap-7 px-8 py-7">
      <header class="flex gap-4">
        <IconTile size="lg" tone="neutral" class="mt-1">
          <FileText :size="20" :stroke-width="1.5" aria-hidden="true" />
        </IconTile>

        <div class="flex min-w-0 flex-1 flex-col gap-3">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <h2 class="break-words text-title-1 text-ink" data-testid="skill-detail-name">{{ detail.name }}</h2>
              <p class="mt-0.5 text-small text-ink-subtle">Skill · {{ primaryAgentName }}</p>
            </div>

            <div class="flex shrink-0 items-center gap-2">
              <SkillStatus :status="health" />
              <button
                type="button"
                :class="ICON_BUTTON"
                aria-haspopup="menu"
                :aria-expanded="menu?.anchor.scope === 'skill'"
                aria-label="Skill actions"
                data-testid="skill-actions"
                @click="openSkillMenu"
              >
                <Ellipsis :size="16" :stroke-width="1.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <p
            v-if="detail.description !== undefined"
            class="max-w-prose text-body text-ink-muted"
            data-testid="skill-detail-description"
          >
            {{ detail.description }}
          </p>

          <div class="flex flex-wrap items-center gap-2">
            <span
              v-if="liveAgents.length > 0"
              :class="META_CHIP"
              role="img"
              :aria-label="`Detected for ${agentNamesLabel}`"
              data-testid="skill-agents"
            >
              <span v-for="agentId in liveAgents" :key="agentId" :title="agentNameOf(agentId)">
                <AgentMark :agent="agentId" :size="14" />
              </span>
            </span>
            <span :class="META_CHIP" data-testid="skill-installation-count">
              <Package :size="14" :stroke-width="1.5" aria-hidden="true" />
              {{ installationCountLabel }}
            </span>
          </div>
        </div>
      </header>

      <div class="border-t border-border" />

      <Notice v-if="detail.problem !== undefined" tone="broken" data-testid="skill-broken-notice">
        <span class="text-base-medium text-ink">Broken.</span>
        <span class="text-ink-muted"> {{ problemCopy(detail.problem) }}</span>
      </Notice>

      <section ref="installationsSection" class="flex flex-col gap-3" aria-labelledby="skill-installations-label">
        <h3 id="skill-installations-label" class="text-title-3 text-ink">Installations</h3>

        <article
          v-for="(installation, index) in detail.installations"
          :key="installation.key"
          class="flex items-center gap-3 rounded-card border p-3 transition-colors"
          :class="emphasized === installation.key ? 'border-accent bg-accent-tint' : 'border-border bg-canvas'"
          :data-installation-index="index"
          data-testid="installation"
        >
          <IconTile size="md" tone="raised">
            <AgentMark :agent="installation.agentId" :size="16" />
          </IconTile>

          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <p class="text-title-3 text-ink">{{ installation.agentName }}</p>
            <p class="break-words font-mono text-mono text-ink-subtle" data-testid="installation-path">
              {{ installation.path
              }}<template v-if="installation.linkTarget !== undefined"> → {{ installation.linkTarget }}</template>
            </p>
            <p
              class="flex items-center gap-1.5 text-small text-ink-muted"
              :data-testid="`installation-caption-${captionKind(installation)}`"
            >
              <span class="size-1.5 shrink-0 rounded-full" :class="captionDot(installation)" aria-hidden="true" />
              <span v-if="installation.isShadowed">
                <ShadowedCaption :precedence-path="installation.precedencePath" />
              </span>
              <span v-else-if="installation.identicalTo !== undefined">
                Identical to the {{ installation.identicalTo }} copy
              </span>
              <span v-else-if="installation.managed !== undefined">
                Installed from
                <span class="font-mono text-mono">{{ installation.managed.origin }}</span>
                on {{ formatScanDate(installation.managed.installedAt) }}
              </span>
              <span v-else-if="installation.role === 'native'">Native installation</span>
              <span v-else>Compatibility source</span>
            </p>
          </div>

          <div class="flex shrink-0 items-center gap-1.5">
            <span data-testid="installation-status">
              <SkillStatus :status="installation.status" />
            </span>
            <RevealButton
              is-icon-only
              variant="ghost"
              size="sm"
              :class="ICON_BUTTON"
              :accessible-name="`Reveal ${installation.agentName} at ${installation.path} in Finder`"
              data-testid="installation-reveal-inline"
              @click="revealRow(installation)"
            />
            <button
              type="button"
              :class="ICON_BUTTON"
              aria-haspopup="menu"
              :aria-expanded="menuInstallation?.key === installation.key"
              :aria-label="`Actions for ${installation.agentName} at ${installation.path}`"
              data-testid="installation-actions"
              @click="openInstallationMenu($event, installation)"
            >
              <Ellipsis :size="16" :stroke-width="1.5" aria-hidden="true" />
            </button>
          </div>
        </article>
      </section>

      <section class="flex flex-col gap-3" aria-labelledby="skill-details-label">
        <h3 id="skill-details-label" class="text-title-3 text-ink">Skill details</h3>
        <dl class="flex flex-col gap-2 text-body">
          <div v-for="row in detailRows" :key="row.label" class="flex gap-6">
            <dt class="w-40 shrink-0 text-ink-muted">{{ row.label }}</dt>
            <dd class="m-0 min-w-0 text-ink" :data-testid="row.testId">{{ row.value }}</dd>
          </div>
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

    <div ref="menuLayer" class="contents">
      <div v-if="menu !== null" class="fixed inset-0 z-20" data-testid="installation-menu-scrim" @click="closeMenu()" />

      <Menu
        v-if="menu !== null && menu.mode === 'actions'"
        class="fixed z-30 -translate-x-full"
        :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
        :aria-label="menu.anchor.scope === 'skill' ? 'Skill actions' : 'Installation actions'"
        :data-testid="menu.anchor.scope === 'skill' ? 'skill-menu' : 'installation-menu'"
        tabindex="-1"
        @keydown.esc.stop.prevent="closeMenu()"
      >
        <template v-if="menu.anchor.scope === 'skill'">
          <MenuItem data-testid="skill-reveal" @click="revealSkill">Reveal in Finder</MenuItem>
          <MenuItem v-if="copyTargets.length > 0" data-testid="skill-install-from" @click="showCopyTargets">
            Install to another agent…
          </MenuItem>
        </template>
        <template v-else>
          <MenuItem data-testid="installation-reveal" @click="revealInstallation">Reveal in Finder</MenuItem>
          <MenuItem v-if="copyTargets.length > 0" data-testid="installation-install-from" @click="showCopyTargets">
            Install to another agent…
          </MenuItem>
          <MenuItem
            v-if="menuInstallation !== undefined && canRemove(menuInstallation)"
            tone="danger"
            data-testid="installation-remove"
            @click="removeInstallation"
          >
            Remove…
          </MenuItem>
        </template>
      </Menu>

      <Menu
        v-if="menu !== null && menu.mode === 'targets'"
        class="fixed z-30 -translate-x-full"
        :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
        :aria-label="menu.anchor.scope === 'skill' ? 'Skill actions' : 'Installation actions'"
        :data-testid="menu.anchor.scope === 'installation' ? 'installation-menu' : 'skill-target-menu'"
        tabindex="-1"
        @keydown.esc.stop.prevent="closeMenu()"
      >
        <p class="ds-overline px-3 pt-2 pb-2 text-ink-subtle">Install {{ detail.name }} into</p>
        <InstallTargetList :targets="copyTargets" test-id="installation-target" @select="copyTo" />
      </Menu>
    </div>
  </div>

  <SkillsPlaceholderView v-else-if="isUnavailable || key === ''" />

  <div v-else class="grid h-full place-content-center gap-3 px-9 text-center" data-testid="skills-stale">
    <IconTile size="lg" tone="neutral" class="mx-auto">
      <TriangleAlert :size="20" :stroke-width="1.5" class="text-status-broken" aria-hidden="true" />
    </IconTile>
    <p class="text-title-3 font-medium text-ink-muted">No longer in the last scan</p>
    <p class="max-w-sm text-small text-ink-subtle">
      {{ key }} was open, but the scan that finished did not find it. The list shows what that scan did find.
    </p>
    <div class="mt-2">
      <Button variant="secondary" size="sm" data-testid="skills-stale-clear" @click="clearSelection">
        Clear selection
      </Button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Ellipsis, FileText, Package, TriangleAlert } from '@lucide/vue'
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import type { InstallationRef } from '../../../shared/ipc/state'
import { installationStatusRank, normaliseResourceName } from '../../../shared/scan'
import { revealInFinder } from '../bridge/client'
import AgentMark from '../components/AgentMark/AgentMark.vue'
import InstallTargetList from '../components/InstallTargetList/InstallTargetList.vue'
import RevealButton from '../components/RevealButton/RevealButton.vue'
import ShadowedCaption from '../components/ShadowedCaption/ShadowedCaption.vue'
import SkillStatus from '../components/SkillStatus/SkillStatus.vue'
import Button from '../components/ui/Button/Button.vue'
import IconTile from '../components/ui/IconTile/IconTile.vue'
import Menu from '../components/ui/Menu/Menu.vue'
import MenuItem from '../components/ui/MenuItem/MenuItem.vue'
import Notice from '../components/ui/Notice/Notice.vue'
import { useHighlight } from '../composables/useHighlight'
import { focusFirstMenuItem } from '../composables/useMenuKeys'
import { useProvidedWriteFlow } from '../composables/useWriteFlow'
import { agentDisplayName } from '../derive/agents'
import { deriveCopyTargets, type InstallTarget } from '../derive/install'
import { formatScanDate } from '../derive/format'
import { canRemoveInstallation } from '../derive/remove'
import { deriveSkillDetail, type SkillInstallationView } from '../derive/skills'
import { problemCopy } from '../derive/problem-copy'
import { useAppStateStore } from '../stores/app-state'
import SkillsPlaceholderView from './SkillsPlaceholderView.vue'

// The route is the selection. The detail is derived from the same scan the list
// used, so a filter that hides the row cannot blank the pane, and nothing here
// renders the SKILL.md body (`docs/product/skills-ux.md`).
const store = useAppStateStore()
const route = useRoute()
const router = useRouter()

const key = computed(() => normaliseResourceName(String(route.params.name ?? '')))
const detail = computed(() => deriveSkillDetail(store.state?.scan ?? null, key.value, store.state?.adapters ?? []))

// A selection with no inventory behind it has no Installation to explain; the
// pane says so rather than showing the previous inventory as if it were current.
const isUnavailable = computed(() => store.skills.kind !== 'rows')

const ICON_BUTTON =
  'ds-interactive flex size-control-lg shrink-0 items-center justify-center rounded-pill border border-input bg-surface-raised text-ink-muted hover:bg-accent-tint'
const META_CHIP = 'inline-flex h-6 items-center gap-1.5 rounded-pill bg-canvas px-2.5 text-small text-ink-muted'

const agentNameOf = (agentId: SkillInstallationView['agentId']): string =>
  agentDisplayName(store.state?.adapters ?? [], agentId)

/** Shadowed copies keep their card and their status, but count for nothing. */
const liveInstallations = computed(() => (detail.value?.installations ?? []).filter((copy) => !copy.isShadowed))

/** The agents with a live Installation, deduplicated, in the scan's order. */
const liveAgents = computed(() => [...new Set(liveInstallations.value.map((copy) => copy.agentId))])

const agentNamesLabel = computed(() => liveAgents.value.map(agentNameOf).join(', '))

const primaryAgentName = computed(() => liveInstallations.value[0]?.agentName ?? 'No agent')

const agentCount = computed(
  () => `${liveInstallations.value.length} ${liveInstallations.value.length === 1 ? 'agent' : 'agents'}`,
)
const installationCountLabel = computed(
  () => `${liveInstallations.value.length} ${liveInstallations.value.length === 1 ? 'installation' : 'installations'}`,
)

/** Healthy is the absence of a problem, not a fifth Installation status. */
const health = computed(() => {
  const worst = liveInstallations.value.reduce<SkillInstallationView | undefined>(
    (current, copy) =>
      current === undefined || installationStatusRank(copy.status) > installationStatusRank(current.status)
        ? copy
        : current,
    undefined,
  )
  return worst?.status === 'drifted' || worst?.status === 'broken' ? worst.status : 'healthy'
})

const lastModified = computed(() => {
  const completedAt = store.state?.scan?.completedAt
  return completedAt === undefined ? '' : formatScanDate(completedAt)
})

const detailRows = computed(() => [
  { label: 'Source', value: 'Local filesystem' },
  { label: 'Format', value: 'Markdown' },
  { label: 'Last modified', value: lastModified.value, testId: 'skill-last-modified' },
  { label: 'Installed in', value: agentCount.value, testId: 'skill-installed-in' },
])

type CaptionKind = 'shadowed' | 'identical' | 'origin' | 'native' | 'compat'

const captionKind = (installation: SkillInstallationView): CaptionKind => {
  if (installation.isShadowed) return 'shadowed'
  if (installation.identicalTo !== undefined) return 'identical'
  if (installation.managed !== undefined) return 'origin'
  return installation.role === 'native' ? 'native' : 'compat'
}

const captionDot = (installation: SkillInstallationView): string => {
  if (installation.isShadowed || installation.status === 'broken') return 'bg-status-broken'
  if (installation.status === 'drifted') return 'bg-status-drifted'
  return 'bg-status-ok-dot'
}

type PreviewTab = 'overview' | 'skill-md'

const PREVIEW_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'skill-md', label: 'SKILL.md' },
] as const satisfies readonly { readonly id: PreviewTab; readonly label: string }[]

const previewTab = ref<PreviewTab>('overview')

/** The body is shown raw, never rendered: a Markdown renderer is a sanitizer this screen does not own. */
const previewLines = computed(() => {
  const current = detail.value
  if (current === undefined) return []
  if (previewTab.value === 'overview') {
    return [
      `# ${current.name.charAt(0).toUpperCase()}${current.name.slice(1)}`,
      current.description ?? 'No description in the frontmatter.',
    ]
  }
  return current.frontmatter.length > 0
    ? ['---', ...current.frontmatter.map((entry) => `${entry.key}: ${entry.value}`), '---']
    : []
})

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
/** What the menu hangs from; a card menu always carries the copy it names. */
type MenuAnchor =
  { readonly scope: 'skill' } | { readonly scope: 'installation'; readonly installation: SkillInstallationView }

interface MenuState {
  readonly anchor: MenuAnchor
  readonly mode: 'actions' | 'targets'
  readonly x: number
  readonly y: number
}

const writeFlow = useProvidedWriteFlow()
const menu = ref<MenuState | null>(null)
const menuLayer = ref<HTMLElement | null>(null)
const menuTrigger = ref<HTMLElement | null>(null)

const menuInstallation = computed(() =>
  menu.value?.anchor.scope === 'installation' ? menu.value.anchor.installation : undefined,
)

/** The popover's gap below the button it hangs from. */
const MENU_OFFSET_Y = 6

const copyTargets = computed<readonly InstallTarget[]>(() => {
  if (detail.value === undefined) return []
  return deriveCopyTargets(
    store.state?.adapters ?? [],
    store.state?.scan ?? null,
    store.state?.availability ?? [],
    detail.value.key,
  )
})

const focusMenu = (): void => {
  void nextTick(() => {
    const root = menuLayer.value?.querySelector<HTMLElement>('[role="menu"]') ?? null
    if (root !== null && !focusFirstMenuItem(root)) root.focus()
  })
}

/** Closing returns the keyboard to the button that opened the menu. */
const closeMenu = (shouldRestoreFocus = true): void => {
  menu.value = null
  if (shouldRestoreFocus && menuTrigger.value?.isConnected === true) menuTrigger.value.focus()
}

/** The menu hangs from the button's trailing edge, so the last column never overflows. */
const openAt = (event: MouseEvent, anchor: MenuAnchor, mode: MenuState['mode']): void => {
  if (!(event.currentTarget instanceof HTMLElement)) return
  menuTrigger.value = event.currentTarget
  const rect = event.currentTarget.getBoundingClientRect()
  menu.value = { anchor, mode, x: rect.right, y: rect.bottom + MENU_OFFSET_Y }
  focusMenu()
}

const openSkillMenu = (event: MouseEvent): void => {
  openAt(event, { scope: 'skill' }, 'actions')
}

const openInstallationMenu = (event: MouseEvent, installation: SkillInstallationView): void => {
  openAt(event, { scope: 'installation', installation }, 'actions')
}

const showCopyTargets = (): void => {
  if (menu.value === null) return
  menu.value = { ...menu.value, mode: 'targets' }
  focusMenu()
}

/** The Installation the menu names, as the bridge names one: never a path. */
const installationRefOf = (installation: SkillInstallationView): InstallationRef | undefined =>
  detail.value === undefined
    ? undefined
    : { agentId: installation.agentId, sourceId: installation.sourceId, resourceName: detail.value.name }

const revealRow = (installation: SkillInstallationView): void => {
  const ref = installationRefOf(installation)
  if (ref !== undefined) void revealInFinder({ kind: 'installation', ...ref })
}

const revealInstallation = (): void => {
  const current = menuInstallation.value
  if (current === undefined) return
  closeMenu()
  revealRow(current)
}

/** The header reveals the live copy that names the skill in the list. */
const revealSkill = (): void => {
  const first = liveInstallations.value[0] ?? detail.value?.installations[0]
  closeMenu()
  if (first !== undefined) revealRow(first)
}

/** The agent was chosen first; main resolves the Installation itself. */
const copyTo = (target: InstallTarget): void => {
  const current = menu.value
  if (current === null || !target.isAvailable) return
  const source = menuInstallation.value
  const from = source === undefined ? undefined : installationRefOf(source)
  if (current.anchor.scope === 'installation' && from === undefined) return
  closeMenu()
  if (from === undefined) void writeFlow.previewInstall(target.agentId)
  else void writeFlow.previewInstall(target.agentId, from)
}

/** Remove acts on the row the menu names, never on the skill as a whole. */
const canRemove = (installation: SkillInstallationView): boolean =>
  canRemoveInstallation(store.state?.adapters ?? [], installation.agentId)

const removeInstallation = (): void => {
  const current = menuInstallation.value
  if (current === undefined) return
  const ref = installationRefOf(current)
  if (ref === undefined) return
  closeMenu()
  void writeFlow.previewRemove(ref)
}

const clearSelection = (): void => {
  void router.replace({ name: 'skills' })
}

// A menu opened against one skill must never act on another, and the preview
// tab is view state that belongs to the skill it was opened on.
watch(key, () => {
  closeMenu(false)
  previewTab.value = 'overview'
})
</script>
