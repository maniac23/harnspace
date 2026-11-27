<template>
  <div v-if="isOpen" class="fixed inset-0 z-50" data-testid="command-palette">
    <div class="absolute inset-0 bg-scrim" data-testid="command-palette-scrim" @click="close" />

    <section
      ref="panel"
      class="ds-glass absolute top-24 left-1/2 flex max-h-2/3 w-sheet -translate-x-1/2 flex-col overflow-hidden rounded-sheet border border-glass-hairline shadow-sheet"
      data-testid="command-palette-panel"
      @keydown="onPanelKeydown"
    >
      <template v-if="view === 'commands'">
        <div class="flex shrink-0 items-center gap-3 border-b border-border px-5 py-4">
          <Search :size="16" :stroke-width="1.5" class="shrink-0 text-ink-subtle" aria-hidden="true" />
          <input
            ref="field"
            v-model="query"
            type="text"
            role="combobox"
            aria-label="Commands"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls="command-palette-commands"
            :aria-activedescendant="activeId === null ? undefined : optionId(activeId)"
            aria-haspopup="listbox"
            autocomplete="off"
            spellcheck="false"
            placeholder="Type a command"
            class="min-w-0 flex-1 bg-transparent text-body text-ink placeholder:text-ink-subtle"
            data-testid="command-palette-input"
          />
          <kbd class="rounded-control border border-border px-1.5 py-0.5 font-mono text-caption text-ink-subtle"
            >Esc</kbd
          >
        </div>

        <div
          id="command-palette-commands"
          class="flex min-h-0 flex-col gap-1 overflow-y-auto p-2"
          role="listbox"
          aria-label="Commands"
        >
          <template v-for="group in visibleGroups" :key="group.label">
            <p class="ds-overline px-3 pt-2 pb-1">{{ group.label }}</p>
            <button
              v-for="command in group.commands"
              :id="optionId(command.id)"
              :key="command.id"
              type="button"
              role="option"
              tabindex="-1"
              class="ds-interactive flex h-control-lg shrink-0 items-center gap-3 rounded-row px-3 text-left text-base"
              :class="{
                'bg-accent-tint text-ink': command.id === activeId,
                'text-ink-muted': command.id !== activeId && command.isDisabled !== true,
                'text-ink-subtle': command.isDisabled === true,
              }"
              :aria-selected="command.id === activeId"
              :aria-disabled="command.isDisabled === true || undefined"
              :data-command-id="command.id"
              @mousedown.prevent
              @mousemove="highlight(command)"
              @click="run(command)"
            >
              <component :is="command.icon" :size="14" :stroke-width="1.5" class="shrink-0" aria-hidden="true" />
              <span>{{ command.label }}</span>
            </button>
          </template>

          <p
            v-if="visibleCommands.length === 0"
            class="px-3 py-4 text-small text-ink-muted"
            data-testid="command-palette-empty"
          >
            No commands match
          </p>
        </div>
      </template>

      <template v-else>
        <div class="flex shrink-0 items-center gap-2 border-b border-border px-3 py-3">
          <button
            type="button"
            class="ds-interactive grid size-8 place-items-center rounded-control text-ink-muted hover:bg-accent-tint hover:text-ink"
            aria-label="Back to commands"
            data-testid="command-palette-back"
            @click="backToCommands"
          >
            <ChevronLeft :size="16" :stroke-width="1.5" aria-hidden="true" />
          </button>
          <h2 id="command-palette-install-title" class="ds-overline">Install into</h2>
        </div>

        <div
          class="min-h-0 overflow-y-auto p-2"
          role="menu"
          aria-labelledby="command-palette-install-title"
          data-testid="palette-install-targets"
        >
          <InstallTargetList :targets="targets" test-id="palette-install-target" @select="chooseTarget" />
        </div>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import {
  Bot,
  Box,
  ChevronLeft,
  Database,
  FileText,
  Info,
  LayoutGrid,
  Network,
  Plus,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
} from '@lucide/vue'
import { computed, nextTick, onMounted, onUnmounted, ref, watch, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import type { InstallationRef } from '../../../../shared/ipc/state'
import { normaliseResourceName } from '../../../../shared/scan'
import { revealInFinder } from '../../bridge/client'
import { useProvidedWriteFlow } from '../../composables/useWriteFlow'
import type { InstallTarget } from '../../derive/install'
import { deriveSkillDetail } from '../../derive/skills'
import { SHIPPED_ROUTE_PATHS } from '../../routes'
import { useAppStateStore } from '../../stores/app-state'
import InstallTargetList from '../InstallTargetList/InstallTargetList.vue'

/**
 * The app-wide command palette (`docs/product/skills-ux.md`): one glass overlay
 * over the scrim, a field and a named listbox. It filters command labels only,
 * runs every command immediately except the write its install flow previews,
 * and dismisses on Escape or a scrim click. It is deliberately not a dialog and
 * does not trap focus; the listbox is the only thing its accessible name names.
 */
type CommandGroup = 'Actions' | 'Sections' | 'Settings'
type PaletteView = 'commands' | 'install'

interface PaletteCommand {
  readonly id: string
  readonly label: string
  readonly group: CommandGroup
  readonly icon: Component
  readonly isDisabled?: boolean
  readonly run: () => void
}

const GROUPS: readonly CommandGroup[] = ['Actions', 'Sections', 'Settings']

const store = useAppStateStore()
const route = useRoute()
const router = useRouter()
const { targets, isInstallEnabled, previewInstall } = useProvidedWriteFlow()

const isOpen = ref(false)
const view = ref<PaletteView>('commands')
const query = ref('')
const activeId = ref<string | null>(null)
const panel = ref<HTMLElement | null>(null)
const field = ref<HTMLInputElement | null>(null)
let trigger: HTMLElement | null = null

const queryString = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)

const selectedSkill = computed<InstallationRef | null>(() => {
  if (route.name !== 'skill-detail') return null
  const name = route.params.name
  if (typeof name !== 'string' || name === '') return null

  const detail = deriveSkillDetail(store.state?.scan ?? null, normaliseResourceName(name), store.state?.adapters ?? [])
  if (detail === undefined) return null

  const requestedAgent = queryString(route.query.agent)
  const requestedSource = queryString(route.query.source)
  const installation =
    detail.installations.find(
      (candidate) => candidate.agentId === requestedAgent && candidate.sourceId === requestedSource,
    ) ?? detail.installations.find((candidate) => !candidate.isShadowed)
  if (installation === undefined) return null

  return { agentId: installation.agentId, sourceId: installation.sourceId, resourceName: detail.name }
})

const close = (): void => {
  if (!isOpen.value) return
  isOpen.value = false
  view.value = 'commands'
  query.value = ''
  activeId.value = null

  const target = trigger
  trigger = null
  void nextTick(() => {
    if (target?.isConnected === true) target.focus()
  })
}

const open = (): void => {
  if (isOpen.value) return
  trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  view.value = 'commands'
  query.value = ''
  isOpen.value = true
  activeId.value = firstEnabledId()
  void nextTick(() => field.value?.focus())
}

const toggle = (): void => {
  if (isOpen.value) close()
  else open()
}

const showInstall = (): void => {
  view.value = 'install'
  query.value = ''
  activeId.value = null
  void nextTick(() => {
    panel.value?.querySelector<HTMLElement>('[data-testid="palette-install-target"]:not([disabled])')?.focus()
  })
}

const backToCommands = (): void => {
  view.value = 'commands'
  activeId.value = firstEnabledId()
  void nextTick(() => field.value?.focus())
}

const chooseTarget = (target: InstallTarget): void => {
  close()
  void previewInstall(target.agentId)
}

const navigate = (path: string): void => {
  close()
  void router.push(path)
}

const revealSelected = (): void => {
  const target = selectedSkill.value
  if (target === null) return
  close()
  void revealInFinder({ kind: 'installation', ...target })
}

const commands = computed<readonly PaletteCommand[]>(() => [
  {
    id: 'install',
    label: 'Install skill…',
    group: 'Actions',
    icon: Plus,
    isDisabled: !isInstallEnabled.value,
    run: showInstall,
  },
  {
    id: 'rescan',
    label: 'Rescan now',
    group: 'Actions',
    icon: RefreshCw,
    run: () => {
      close()
      void store.startScan()
    },
  },
  {
    id: 'reveal',
    label: 'Reveal selected skill in Finder',
    group: 'Actions',
    icon: FileText,
    isDisabled: selectedSkill.value === null,
    run: revealSelected,
  },
  {
    id: 'dashboard',
    label: 'Go to Dashboard',
    group: 'Sections',
    icon: LayoutGrid,
    run: () => navigate(SHIPPED_ROUTE_PATHS.dashboard),
  },
  {
    id: 'skills',
    label: 'Go to Skills',
    group: 'Sections',
    icon: FileText,
    run: () => navigate(SHIPPED_ROUTE_PATHS.skills),
  },
  {
    id: 'plugins',
    label: 'Go to Plugins',
    group: 'Sections',
    icon: Box,
    run: () => navigate(SHIPPED_ROUTE_PATHS.plugins),
  },
  {
    id: 'mcp',
    label: 'Go to MCP servers',
    group: 'Sections',
    icon: Network,
    run: () => navigate(SHIPPED_ROUTE_PATHS.mcp),
  },
  {
    id: 'agents',
    label: 'Go to Agents',
    group: 'Sections',
    icon: Bot,
    run: () => navigate(SHIPPED_ROUTE_PATHS.agents),
  },
  {
    id: 'general',
    label: 'Go to General',
    group: 'Settings',
    icon: Settings,
    run: () => navigate(SHIPPED_ROUTE_PATHS.settingsGeneral),
  },
  {
    id: 'settings-agents',
    label: 'Go to Agents',
    group: 'Settings',
    icon: SlidersHorizontal,
    run: () => navigate(SHIPPED_ROUTE_PATHS.settingsAgents),
  },
  {
    id: 'backups',
    label: 'Go to Backups',
    group: 'Settings',
    icon: Database,
    run: () => navigate(SHIPPED_ROUTE_PATHS.settingsBackups),
  },
  {
    id: 'about',
    label: 'Go to About',
    group: 'Settings',
    icon: Info,
    run: () => navigate(SHIPPED_ROUTE_PATHS.settingsAbout),
  },
])

const visibleGroups = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return GROUPS.map((label) => ({
    label,
    commands: commands.value.filter(
      (command) => command.group === label && command.label.toLowerCase().includes(needle),
    ),
  })).filter((group) => group.commands.length > 0)
})

const visibleCommands = computed(() => visibleGroups.value.flatMap((group) => group.commands))

const firstEnabledId = (): string | null =>
  visibleCommands.value.find((command) => command.isDisabled !== true)?.id ?? null

const optionId = (id: string): string => `command-option-${id}`

const move = (delta: 1 | -1): void => {
  const enabled = visibleCommands.value.filter((command) => command.isDisabled !== true)
  if (enabled.length === 0) {
    activeId.value = null
    return
  }

  const current = enabled.findIndex((command) => command.id === activeId.value)
  const next =
    current === -1 ? (delta === 1 ? 0 : enabled.length - 1) : Math.min(Math.max(current + delta, 0), enabled.length - 1)
  activeId.value = enabled[next]?.id ?? null
  void nextTick(() => {
    if (activeId.value !== null) {
      panel.value?.querySelector<HTMLElement>(`#${optionId(activeId.value)}`)?.scrollIntoView?.({ block: 'nearest' })
    }
  })
}

const highlight = (command: PaletteCommand): void => {
  if (command.isDisabled !== true) activeId.value = command.id
}

const run = (command: PaletteCommand): void => {
  if (command.isDisabled === true) return
  command.run()
}

const moveTarget = (delta: 1 | -1): void => {
  const options = [
    ...(panel.value?.querySelectorAll<HTMLButtonElement>('[data-testid="palette-install-target"]:not([disabled])') ??
      []),
  ]
  if (options.length === 0) return

  const current = options.findIndex((candidate) => candidate === document.activeElement)
  const next =
    current === -1 ? (delta === 1 ? 0 : options.length - 1) : Math.min(Math.max(current + delta, 0), options.length - 1)
  options[next]?.focus()
}

const onPanelKeydown = (event: KeyboardEvent): void => {
  const isArrow = event.key === 'ArrowDown' || event.key === 'ArrowUp'
  const delta = event.key === 'ArrowDown' ? 1 : -1

  if (view.value === 'install') {
    if (!isArrow) return
    event.preventDefault()
    event.stopPropagation()
    moveTarget(delta)
    return
  }

  if (isArrow) {
    event.preventDefault()
    event.stopPropagation()
    move(delta)
    return
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    event.stopPropagation()
    const active = visibleCommands.value.find((command) => command.id === activeId.value)
    if (active !== undefined) run(active)
  }
}

const onWindowKeydown = (event: KeyboardEvent): void => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    toggle()
    return
  }

  if (isOpen.value && event.key === 'Escape') {
    event.preventDefault()
    event.stopImmediatePropagation()
    close()
  }
}

watch(query, () => {
  activeId.value = firstEnabledId()
})

onMounted(() => window.addEventListener('keydown', onWindowKeydown, true))
onUnmounted(() => window.removeEventListener('keydown', onWindowKeydown, true))
</script>
