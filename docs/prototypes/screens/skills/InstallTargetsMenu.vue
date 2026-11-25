<template>
  <div v-if="menu !== null" data-testid="install-targets">
    <div class="absolute inset-0 z-30" data-testid="install-targets-scrim" @click="store.closeInstallTargets()" />

    <!-- The shipping popover's treatment: the glass surface, its overline and
         `InstallTargetList`. Only the anchor differs — it hangs from the
         control that opened it, so a card's menu and the header agree. -->
    <div
      class="fixed z-40 w-popover -translate-x-full rounded-xl border border-glass-hairline bg-glass-tint p-3 shadow-popover backdrop-blur-(--ah-glass-blur) backdrop-saturate-(--ah-glass-saturate)"
      :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
      role="menu"
      aria-label="Install into an agent"
    >
      <p class="px-3 pt-2 pb-3 text-caption tracking-overline text-ink-subtle uppercase">Install into</p>
      <InstallTargetList :targets="menu.targets" test-id="install-target" @select="choose" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import InstallTargetList from '@/components/InstallTargetList/InstallTargetList.vue'

import type { InstallTarget } from '@/derive/install'

import { useSkillsPrototypeStore } from './store'

/**
 * Step one of an install. There is deliberately no default target: two of the
 * three writable folders are read by other agents, so "which agent" is the
 * decision the preview then explains (`docs/product/skills-ux.md`).
 */
const store = useSkillsPrototypeStore()

const menu = computed(() => store.installTargets)

const choose = (target: InstallTarget): void => {
  store.chooseInstallTarget(target.agentId)
}
</script>
