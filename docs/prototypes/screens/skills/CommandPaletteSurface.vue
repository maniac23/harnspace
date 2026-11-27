<template>
  <div
    class="absolute inset-0 z-40 flex items-start justify-center bg-scrim pt-27"
    data-testid="command-palette"
    @click.self="emit('close')"
  >
    <section
      class="w-140 overflow-hidden rounded-popover border border-glass-hairline bg-glass-tint shadow-sheet backdrop-blur-(--ah-glass-blur) backdrop-saturate-(--ah-glass-saturate)"
      role="dialog"
      aria-modal="true"
      aria-labelledby="command-palette-title"
      data-testid="command-palette-panel"
    >
      <h2 id="command-palette-title" class="sr-only">Command palette</h2>

      <div class="flex items-center gap-3 border-b border-border px-5 py-4">
        <Search :size="16" :stroke-width="1.5" class="shrink-0 text-ink-subtle" aria-hidden="true" />
        <input
          class="min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-subtle"
          placeholder="Type a command"
          aria-label="Commands"
          autocomplete="off"
        />
        <span class="rounded-control border border-border px-1.5 py-0.5 font-mono text-caption text-ink-subtle">Esc</span>
      </div>

      <div class="flex flex-col gap-1 p-2" role="listbox" aria-label="Commands">
        <template v-for="group in GROUPS" :key="group.label">
          <p class="px-3 pt-2 pb-1 text-caption tracking-overline text-ink-subtle uppercase">{{ group.label }}</p>
          <div
            v-for="command in group.commands"
            :key="command.label"
            class="flex h-control-lg items-center gap-3 rounded-row px-3 text-base"
            :class="{
              'bg-accent-tint': command.selected === true,
              'opacity-40': command.disabled === true,
            }"
            role="option"
            :aria-selected="command.selected === true"
            :aria-disabled="command.disabled === true || undefined"
          >
            <component
              :is="command.icon"
              :size="14"
              :stroke-width="1.5"
              class="shrink-0 text-ink-muted"
              aria-hidden="true"
            />
            {{ command.label }}
            <span v-if="command.hint !== undefined" class="ml-auto text-caption text-ink-subtle">{{ command.hint }}</span>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import {
  Bot,
  Box,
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
import type { Component } from 'vue'

/**
 * The command palette as a surface, not an interaction model: the panel, the
 * field, the grouped results and the empty query, drawn over the screen where
 * `skills-ux.md` says it appears. The commands are that document's list, in
 * its order; `Reveal selected skill in Finder` is listed and disabled because
 * this state has no selection.
 */
interface PaletteCommand {
  readonly label: string
  readonly icon: Component
  readonly hint?: string
  readonly selected?: boolean
  readonly disabled?: boolean
}

const GROUPS: readonly { readonly label: string; readonly commands: readonly PaletteCommand[] }[] = [
  {
    label: 'Actions',
    commands: [
      { label: 'Install skill…', icon: Plus, hint: '↵', selected: true },
      { label: 'Rescan now', icon: RefreshCw },
      { label: 'Reveal selected skill in Finder', icon: FileText, disabled: true },
    ],
  },
  {
    label: 'Sections',
    commands: [
      { label: 'Go to Dashboard', icon: LayoutGrid },
      { label: 'Go to Skills', icon: FileText },
      { label: 'Go to Plugins', icon: Box },
      { label: 'Go to MCP servers', icon: Network },
      { label: 'Go to Agents', icon: Bot },
    ],
  },
  {
    label: 'Settings',
    commands: [
      { label: 'Go to General', icon: Settings },
      { label: 'Go to Agents', icon: SlidersHorizontal },
      { label: 'Go to Backups', icon: Database },
      { label: 'Go to About', icon: Info },
    ],
  },
]

const emit = defineEmits<{ readonly close: [] }>()
</script>
