<template>
  <div class="flex h-screen overflow-hidden">
    <AppSidebar v-if="isNavigationShown" />

    <div class="flex min-h-0 min-w-0 flex-1 flex-col bg-canvas">
      <ScanFailureBanner v-if="isScanFailed" @rescan="rescan" />
      <div class="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <RouterView />
      </div>
    </div>

    <CommandPalette />

    <WriteSheet
      v-if="sheet !== null"
      :sheet="sheet"
      @close="close"
      @execute="execute"
      @preview-again="previewAgain"
      @reveal="revealSource"
      @reveal-backup="revealBackup"
      @rescan="rescan"
    />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterView, useRoute } from 'vue-router'

import AppSidebar from './components/AppSidebar/AppSidebar.vue'
import CommandPalette from './components/CommandPalette/CommandPalette.vue'
import ScanFailureBanner from './components/ScanFailureBanner/ScanFailureBanner.vue'
import WriteSheet from './components/WriteSheet/WriteSheet.vue'
import { provideWriteFlow } from './composables/useWriteFlow'
import { useAppStateStore } from './stores/app-state'

/**
 * The one shell every section route shares: the navigation column, then the
 * content column the screen owns. The sidebar sits outside `RouterView`, so it
 * is not re-created when a detail route changes, and the content column paints
 * the opaque canvas while the column itself stays transparent for vibrancy
 * (`docs/architecture/renderer-host.md`, The navigation column). Setup is a
 * first-run flow, not a section, and NotFound is not a destination.
 *
 * The write flow and the command palette are shell-owned too: both outlive the
 * screen that started them, so a palette install can open its sheet over the
 * route the user was already reading.
 */
const route = useRoute()
const isNavigationShown = computed(() => route.meta.hasNavigation === true)
const store = useAppStateStore()
const isScanFailed = computed(() => store.state?.lastScanOutcome?.kind === 'failed')
const rescan = (): void => {
  void store.startScan()
}
const { sheet, execute, previewAgain, close, revealSource, revealBackup } = provideWriteFlow()
</script>
