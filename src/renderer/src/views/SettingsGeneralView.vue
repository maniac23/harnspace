<template>
  <main class="flex min-h-screen flex-col bg-canvas" data-testid="settings-general">
    <header
      class="flex h-(--ah-size-toolbar) shrink-0 items-center gap-(--ah-space-5) border-b border-border px-(--ah-space-6)"
    >
      <h1 class="text-title-3 text-text">General</h1>
      <span class="flex-1" />
      <SettingsNav />
    </header>

    <div class="mx-auto flex w-full max-w-3xl flex-col gap-(--ah-space-8) px-(--ah-space-9) py-(--ah-space-9)">
      <section class="flex flex-col gap-(--ah-space-4)" aria-labelledby="settings-theme-heading">
        <div class="flex flex-col gap-(--ah-space-2)">
          <h2 id="settings-theme-heading" class="text-title-2 text-text">Theme</h2>
          <p class="text-body text-text-muted">
            The choice applies immediately and is remembered. System follows the appearance macOS reports.
          </p>
        </div>

        <fieldset :key="themeFormKey" class="flex flex-col gap-(--ah-space-3)">
          <legend class="mb-(--ah-space-2) text-caption uppercase tracking-overline text-text-muted">Appearance</legend>
          <label
            v-for="option in THEME_OPTIONS"
            :key="option.value"
            class="flex items-start gap-(--ah-space-4) rounded-lg border border-border bg-surface p-(--ah-space-5)"
            data-testid="settings-theme-option"
            :data-theme-value="option.value"
          >
            <input
              type="radio"
              name="settings-theme"
              class="mt-(--ah-space-1) size-(--ah-space-4)"
              :value="option.value"
              :checked="store.theme === option.value"
              @change="chooseTheme(option.value)"
            />
            <span class="flex flex-col gap-(--ah-space-1)">
              <span class="text-base-medium text-text">{{ option.label }}</span>
              <span class="text-small text-text-subtle">{{ option.description }}</span>
            </span>
          </label>
        </fieldset>

        <p
          v-if="themeError !== undefined"
          class="text-small text-status-broken"
          role="alert"
          data-testid="settings-theme-error"
        >
          {{ themeError }}
        </p>
      </section>

      <section
        class="flex flex-col gap-(--ah-space-4) border-t border-border pt-(--ah-space-7)"
        aria-labelledby="settings-rescan-heading"
      >
        <div class="flex flex-col gap-(--ah-space-2)">
          <h2 id="settings-rescan-heading" class="text-title-2 text-text">Rescan</h2>
          <p class="text-body text-text-muted">
            Read the selected agents' folders again. A scan and a write never run at the same time, so a rescan started
            during a write is refused rather than queued.
          </p>
        </div>

        <div class="flex flex-col gap-(--ah-space-4) rounded-lg border border-border bg-surface p-(--ah-space-6)">
          <template v-if="store.isScanning">
            <p class="text-base-medium text-text" data-testid="settings-scan-status">Scanning…</p>
            <progress
              class="h-(--ah-space-1) w-full accent-accent"
              :value="progressValue"
              :max="progressMax"
              data-testid="settings-scan-progressbar"
            >
              {{ progressLabel }}
            </progress>
            <p class="font-mono text-mono text-text-subtle" data-testid="settings-scan-progress">{{ progressLabel }}</p>
          </template>
          <template v-else>
            <p class="text-small text-text-muted" data-testid="settings-scan-note">
              Counts and statuses are from the last completed scan; a pass in flight is not shown as a result.
            </p>
            <Button variant="secondary" size="sm" data-testid="settings-rescan" @click="rescan">Rescan now</Button>
          </template>

          <p
            v-if="rescanError !== undefined"
            class="text-small text-status-broken"
            role="alert"
            data-testid="settings-rescan-error"
          >
            {{ rescanError }}
          </p>
        </div>
      </section>

      <section
        class="flex flex-col gap-(--ah-space-4) border-t border-border pt-(--ah-space-7)"
        aria-labelledby="settings-reset-heading"
      >
        <div class="flex flex-col gap-(--ah-space-2)">
          <h2 id="settings-reset-heading" class="text-title-2 text-text">Reset index</h2>
          <p class="text-body text-text-muted">
            Clearing the index costs rebuild time and nothing else. Managed records, backups and settings are kept, so
            every status is rebuilt rather than lost, and a fresh scan starts straight away.
          </p>
        </div>

        <div
          v-if="!isConfirmingReset"
          class="flex flex-col gap-(--ah-space-3) rounded-lg border border-border bg-surface p-(--ah-space-6)"
        >
          <p v-if="hasReset" class="text-small text-text-muted" data-testid="settings-reset-done">
            The index was rebuilt from the selected agents' folders. Managed records and backups were kept.
          </p>
          <Button
            variant="secondary"
            size="sm"
            data-testid="settings-reset"
            :disabled="isResetting"
            @click="isConfirmingReset = true"
          >
            Reset index…
          </Button>
        </div>

        <div
          v-else
          class="flex flex-col gap-(--ah-space-4) rounded-lg border border-border bg-surface p-(--ah-space-6)"
        >
          <p class="text-small text-text" data-testid="settings-reset-confirm-copy">
            Reset the index now? The derived row is cleared and every selected agent is read again. Managed records,
            backups and settings are untouched; nothing on disk is deleted.
          </p>
          <div class="flex items-center gap-(--ah-space-3)">
            <Button
              variant="destructive"
              size="sm"
              data-testid="settings-reset-confirm"
              :disabled="isResetting"
              @click="reset"
            >
              {{ isResetting ? 'Resetting…' : 'Reset index' }}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              data-testid="settings-reset-cancel"
              :disabled="isResetting"
              @click="isConfirmingReset = false"
            >
              Cancel
            </Button>
          </div>
          <p
            v-if="resetError !== undefined"
            class="text-small text-status-broken"
            role="alert"
            data-testid="settings-reset-error"
          >
            {{ resetError }}
          </p>
        </div>
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import type { IpcErrorCode } from '../../../shared/ipc/envelope'
import type { Theme } from '../../../shared/ipc/state'
import { resetIndex, writeSettings } from '../bridge/client'
import SettingsNav from '../components/SettingsNav/SettingsNav.vue'
import Button from '../components/ui/Button/Button.vue'
import { agentDisplayName } from '../derive/agents'
import { THEME_OPTIONS } from '../derive/theme'
import { useAppStateStore } from '../stores/app-state'

/**
 * `renderer-host.md`'s Settings → General: theme, rescan and reset index.
 * Nothing here exports, imports, edits a path or changes retention — those are
 * `scope.md`'s Out list, and their absence is the surface.
 */
const store = useAppStateStore()

const themeError = ref<string | undefined>()
const rescanError = ref<string | undefined>()

const isConfirmingReset = ref(false)
const isResetting = ref(false)
const hasReset = ref(false)
const resetError = ref<string | undefined>()

/** Remounting the radios restores the pushed choice after a failed write. */
const themeFormKey = ref(0)

/** One refusal rule, two screens' copy: a conflict names the other half. */
const errorCopy = (code: IpcErrorCode, conflict: string, fallback: string): string =>
  code === 'conflict' ? conflict : fallback

const chooseTheme = async (theme: Theme): Promise<void> => {
  themeError.value = undefined
  const reply = await writeSettings({ theme })
  if (reply.ok) return

  themeError.value = 'That theme could not be saved. Try again.'
  themeFormKey.value += 1
}

const progressValue = computed(() => store.scanProgress?.index ?? 0)
const progressMax = computed(() => store.scanProgress?.total ?? 1)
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
