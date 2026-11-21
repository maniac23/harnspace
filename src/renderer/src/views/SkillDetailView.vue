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
  </article>

  <SkillsPlaceholderView v-else-if="isUnavailable" />
  <NotFoundView v-else />
</template>

<script setup lang="ts">
import { ChevronRight, TriangleAlert } from '@lucide/vue'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { normaliseResourceName } from '../../../shared/scan'
import SkillStatus from '../components/SkillStatus/SkillStatus.vue'
import { deriveSkillDetail } from '../derive/skills'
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

const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const installedOn = (iso: string): string => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

// An attention link names the Installation that caused it: scroll it into view
// once and give it a brief emphasis. The query is evidence, not state.
const installationsSection = ref<HTMLElement | null>(null)
const emphasized = ref<string | null>(null)
let emphasisTimer: ReturnType<typeof setTimeout> | undefined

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
  const row = installationsSection.value?.querySelector<HTMLElement>(`[data-installation-index="${index}"]`)
  emphasized.value = installation.key
  if (row !== null && row !== undefined && typeof row.scrollIntoView === 'function') {
    row.scrollIntoView({ block: 'nearest' })
  }

  if (emphasisTimer !== undefined) clearTimeout(emphasisTimer)
  emphasisTimer = setTimeout(() => {
    emphasized.value = null
  }, 1600)
}

watch(() => [route.query.agent, route.query.source, detail.value?.key], emphasizeInstallation, { immediate: true })

onUnmounted(() => {
  if (emphasisTimer !== undefined) clearTimeout(emphasisTimer)
})
</script>
