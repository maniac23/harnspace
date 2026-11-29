<template>
  <main class="flex min-h-0 flex-1 flex-col bg-canvas" data-testid="settings-general">
    <div class="flex w-full flex-col gap-6 px-8 pt-8 pb-12">
      <SettingsNav />
      <PageHeader title="General" :show-restore="false">
        <template #description> Theme and read sources. Preferences apply immediately and are remembered. </template>
      </PageHeader>

      <Card :padded="false">
        <div class="divide-y divide-border px-5">
          <FormRow
            label="Theme"
            hint="Applies immediately and is remembered. System follows the appearance macOS reports."
          >
            <div class="w-56">
              <Select
                :key="themeFormKey"
                :model-value="store.theme"
                aria-label="Theme"
                data-testid="settings-theme"
                @update:model-value="chooseTheme"
              >
                <option v-for="option in THEME_OPTIONS" :key="option.value" :value="option.value">
                  {{ option.label }}
                </option>
              </Select>
              <p
                v-if="themeError !== undefined"
                class="mt-1.5 text-small text-status-broken"
                role="alert"
                data-testid="settings-theme-error"
              >
                {{ themeError }}
              </p>
            </div>
          </FormRow>

          <FormRow label="Skills folder" :hint="skillsFolderHint">
            <Button variant="secondary" size="lg" data-testid="settings-reveal-skills" @click="revealSkillsFolder">
              <FolderOpen :size="16" :stroke-width="1.5" aria-hidden="true" />
              Reveal in Finder
            </Button>
          </FormRow>

          <FormRow label="Rescan">
            <template #hint>
              <span v-if="store.isScanning">
                A pass is in flight. Counts and statuses stay from the last completed scan until it finishes.
              </span>
              <span v-else>
                Counts and statuses are from the last completed scan; a pass in flight is not shown as a result.
              </span>
            </template>

            <div v-if="store.isScanning" class="flex flex-col items-end gap-1.5" role="status">
              <span class="font-medium text-ink" data-testid="settings-scan-status">Scanning…</span>
              <ProgressBar class="w-32" />
              <code class="font-mono text-caption text-ink-subtle" data-testid="settings-scan-progress">
                {{ progressLabel }}
              </code>
            </div>
            <div v-else class="flex flex-col items-end gap-1.5">
              <Button
                variant="secondary"
                size="lg"
                :disabled="store.hasNoSelectedAgents"
                data-testid="settings-rescan"
                @click="rescan"
              >
                Rescan now
              </Button>
              <p
                v-if="rescanError !== undefined"
                class="text-small text-status-broken"
                role="alert"
                data-testid="settings-rescan-error"
              >
                {{ rescanError }}
              </p>
            </div>
          </FormRow>
        </div>
      </Card>

      <section class="flex flex-col gap-3 border-t border-border pt-7" aria-labelledby="settings-reset-heading">
        <h2 id="settings-reset-heading" class="text-title-2 text-ink">Reset index</h2>

        <Card>
          <FormRow
            label="Index"
            hint="Clearing the index costs rebuild time and nothing else. Managed records, backups and settings are kept, so every status is rebuilt rather than lost, and a fresh scan starts straight away."
          >
            <Button
              v-if="!isConfirmingReset"
              variant="secondary"
              size="lg"
              data-testid="settings-reset"
              :disabled="isResetting"
              @click="isConfirmingReset = true"
            >
              Reset index…
            </Button>
          </FormRow>

          <p
            v-if="hasReset && !isConfirmingReset"
            class="border-t border-border pt-4 text-small text-ink-muted"
            data-testid="settings-reset-done"
          >
            The index was rebuilt from the selected agents' folders. Managed records and backups were kept.
          </p>

          <div v-if="isConfirmingReset" class="border-t border-border pt-4">
            <p class="text-small text-ink" data-testid="settings-reset-confirm-copy">
              Reset the index now? The derived row is cleared and every selected agent is read again. Managed records,
              backups and settings are untouched; nothing on disk is deleted.
            </p>
            <div class="mt-4 flex justify-end gap-3">
              <Button
                variant="ghost"
                size="lg"
                data-testid="settings-reset-cancel"
                :disabled="isResetting"
                @click="isConfirmingReset = false"
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="lg"
                data-testid="settings-reset-confirm"
                :disabled="isResetting"
                @click="reset"
              >
                {{ isResetting ? 'Resetting…' : 'Reset index' }}
              </Button>
            </div>
            <p
              v-if="resetError !== undefined"
              class="mt-3 text-small text-status-broken"
              role="alert"
              data-testid="settings-reset-error"
            >
              {{ resetError }}
            </p>
          </div>
        </Card>
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { FolderOpen } from '@lucide/vue'
import { computed, ref } from 'vue'

import type { IpcErrorCode } from '../../../shared/ipc/envelope'
import type { Theme } from '../../../shared/ipc/state'
import { resetIndex, revealInFinder, writeSettings } from '../bridge/client'
import SettingsNav from '../components/SettingsNav/SettingsNav.vue'
import Button from '../components/ui/Button/Button.vue'
import Card from '../components/ui/Card/Card.vue'
import FormRow from '../components/ui/FormRow/FormRow.vue'
import PageHeader from '../components/ui/PageHeader/PageHeader.vue'
import ProgressBar from '../components/ui/ProgressBar/ProgressBar.vue'
import Select from '../components/ui/Select/Select.vue'
import { agentDescriptorsInOrder, agentDisplayName, agentProseName } from '../derive/agents'
import { joinNames } from '../derive/names'
import { THEME_OPTIONS } from '../derive/theme'
import { useAppStateStore } from '../stores/app-state'

/**
 * `renderer-host.md`'s Settings → General: theme, the shared skills folder,
 * rescan and reset index. Nothing here exports, imports, edits a path or changes
 * retention — those are `scope.md`'s Out list, and their absence is the surface.
 */
const store = useAppStateStore()

const SKILLS_FOLDER_PATH = '~/.agents/skills'

const themeError = ref<string | undefined>()
const rescanError = ref<string | undefined>()

const isConfirmingReset = ref(false)
const isResetting = ref(false)
const hasReset = ref(false)
const resetError = ref<string | undefined>()

/** Remounting the select restores the pushed choice after a failed write. */
const themeFormKey = ref(0)

/** One refusal rule, two screens' copy: a conflict names the other half. */
const errorCopy = (code: IpcErrorCode, conflict: string, fallback: string): string =>
  code === 'conflict' ? conflict : fallback

const isTheme = (value: string): value is Theme => THEME_OPTIONS.some((option) => option.value === value)

const chooseTheme = async (value: string): Promise<void> => {
  if (!isTheme(value)) return

  themeError.value = undefined
  const reply = await writeSettings({ theme: value })
  if (reply.ok) return

  themeError.value = 'That theme could not be saved. Try again.'
  themeFormKey.value += 1
}

/**
 * `~/.agents/skills` is Codex's native skill source and the shared source the
 * other agents read, so it is the folder the row names and reveals. The owner
 * is found in registry order rather than hardcoded, and readers are derived
 * from the registry, so the label and the reveal target cannot disagree.
 */
const skillsFolder = computed(() => {
  const adapters = store.state?.adapters ?? []
  const owner = agentDescriptorsInOrder(adapters)
    .flatMap((adapter) =>
      adapter.sources
        .filter((source) => source.kind === 'skill' && source.path === SKILLS_FOLDER_PATH)
        .map((source) => ({ adapter, source })),
    )
    .at(0)
  const path = owner?.source.path ?? SKILLS_FOLDER_PATH
  const readers = agentDescriptorsInOrder(adapters).flatMap((adapter) => {
    const isReader =
      adapter.capabilities.skill !== 'none' &&
      adapter.sources.some((source) => source.kind === 'skill' && source.path === path)
    return isReader ? [agentProseName(adapters, adapter.agentId)] : []
  })

  return {
    path,
    readers,
    target: owner === undefined ? undefined : { agentId: owner.adapter.agentId, sourceId: owner.source.id },
  }
})

const skillsFolderHint = computed(() => {
  const { path, readers } = skillsFolder.value
  return readers.length === 0 ? path : `${path} · read by ${joinNames(readers)}`
})

const revealSkillsFolder = (): void => {
  if (skillsFolder.value.target === undefined) return
  void revealInFinder({ kind: 'source', ...skillsFolder.value.target })
}

const progressLabel = computed(() => {
  const current = store.scanProgress
  if (current === null) return ''
  return `${agentDisplayName(store.state?.adapters ?? [], current.agentId)} · ${current.sourceId} · source ${current.index} of ${current.total}`
})

/**
 * The reply means "started", not "finished": the state push ends the display,
 * so the note never claims a pass the renderer has not seen land.
 */
const rescan = async (): Promise<void> => {
  rescanError.value = undefined

  const reply = await store.startScan()
  if (reply.ok) return

  rescanError.value = errorCopy(
    reply.error.code,
    'A scan or a write is already running. Wait for it to finish, then rescan.',
    'The scan could not be started. Try again.',
  )
}

const reset = async (): Promise<void> => {
  resetError.value = undefined
  isResetting.value = true
  const reply = await resetIndex()
  isResetting.value = false

  if (!reply.ok) {
    resetError.value = errorCopy(
      reply.error.code,
      'A write is running. Wait for it to finish, then reset the index.',
      'The index could not be reset. Try again.',
    )
    return
  }

  isConfirmingReset.value = false
  hasReset.value = true
}
</script>
