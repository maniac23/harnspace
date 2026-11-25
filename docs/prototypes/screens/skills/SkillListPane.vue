<template>
  <div
    class="flex min-h-0 w-80 shrink-0 flex-col border-r border-border bg-surface"
    aria-label="Skills"
    data-testid="skills-list"
  >
    <!-- The design system has no list-column width: `w-80` is Tailwind's 320px,
         the app's retained pane width. A `list` size token is the recorded gap,
         not this page's to invent (`docs/design/DESIGN.md`). -->
    <!-- The filter lives in the list it filters, not in the page header: it is
         view state over this column, and the section title above is the shell's. -->
    <div class="shrink-0 border-b border-border px-3 py-3">
      <div ref="filterWrap">
        <SearchField v-model="store.filter" placeholder="Filter skills" shortcut="⌘F" data-testid="skills-filter" />
      </div>
    </div>

    <div ref="rowsArea" class="min-h-0 flex-1 overflow-y-auto" @keydown="onKeydown">
      <div
        v-if="facts.list === 'scanning'"
        role="status"
        class="flex flex-col gap-3 border-b border-border px-3 py-3"
        data-testid="skills-scanning"
      >
        <p class="text-small text-ink-muted">
          <span class="font-medium text-ink">Scanning…</span>
          the list below is from the last completed scan.
        </p>
        <!-- No shipping indeterminate indicator exists: this is SkillsView's
             2px pulsing bar, copied so the state can be judged. A Progress
             component is a recorded component gap, not this page's to invent. -->
        <span class="h-0.5 w-full animate-pulse rounded-pill bg-accent" aria-hidden="true" />
        <span class="truncate font-mono text-mono text-ink-subtle">{{ facts.progressLabel }}</span>
      </div>

      <div v-if="emptyList" class="flex flex-col items-start gap-3 px-3 py-4" data-testid="skills-empty-list">
        <h2 class="text-title-3 text-ink">{{ emptyList.title }}</h2>
        <p class="text-small text-ink-muted">{{ emptyList.description }}</p>
        <div
          v-if="emptyList.folders !== undefined"
          class="flex flex-col gap-y-0.5 font-mono text-mono text-ink-subtle"
        >
          <span v-for="folder in emptyList.folders" :key="folder">{{ folder }}</span>
        </div>
        <Button v-if="emptyList.action.to !== undefined" as-child variant="secondary" size="sm">
          <RouterLink :to="emptyList.action.to">{{ emptyList.action.label }}</RouterLink>
        </Button>
        <Button v-else variant="secondary" size="sm" :title="RESCAN_TITLE">{{ emptyList.action.label }}</Button>
      </div>

      <div
        v-else-if="visibleRows.length === 0"
        class="flex flex-col items-start gap-3 px-3 py-4"
        data-testid="skills-no-match"
      >
        <p class="text-small text-ink-muted">No skills match “{{ query }}”.</p>
        <Button variant="ghost" size="sm" data-testid="skills-clear-filter" @click="clearFilter">
          Clear the filter
        </Button>
      </div>

      <div v-else data-testid="skills-rows">
        <!-- `ListRow` cannot express this row: its name and description are two
             flex items that shrink together, so a long description takes a
             name such as `code-review` down to `co…`. The same typography,
             spacing, status and link semantics are composed here with a fixed
             name share; a selected/name-share treatment for `ListRow` is a
             recorded component gap, not this page's to invent. -->
        <RouterLink
          v-for="skill in visibleRows"
          :key="skill.key"
          :to="{ name: 'skill', params: { name: skill.key } }"
          :data-skill-key="skill.key"
          class="ds-interactive flex min-h-row-list items-center gap-4 px-3 hover:bg-accent-tint aria-[current=page]:bg-accent-tint"
          @click="store.closeMenu()"
        >
          <span class="flex min-w-0 flex-1 items-baseline gap-2">
            <span class="max-w-3/5 shrink-0 truncate text-base-medium text-ink">{{ skill.name }}</span>
            <span v-if="skill.description !== undefined" class="min-w-0 truncate text-small text-ink-muted">
              {{ skill.description }}
            </span>
          </span>
          <SkillStatus :status="summaryStatus(skill)" />
        </RouterLink>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import SkillStatus from '@/components/SkillStatus/SkillStatus.vue'
import Button from '@/components/ui/Button/Button.vue'
import SearchField from '@/components/ui/SearchField/SearchField.vue'

import { RESCAN_TITLE } from '../shared/no-ops'
import { normaliseResourceName } from '../../../../src/shared/scan'
import { summaryStatus } from './fixtures'
import { useSkillsPrototypeStore } from './store'

/**
 * The list column: the filter, then the rows or the one block that explains why
 * there are none. It is a fixed width and the split does not resize; the list
 * and the detail scroll independently (`docs/product/skills-ux.md`).
 *
 * A row is a `RouterLink` — the selection is the route — while an arrow key
 * moves the selection with `replace`, so held arrows never fill history nobody
 * can see. The row's own text is name, inline description and the Skill status
 * summary; the detail breaks the summary down.
 */
const store = useSkillsPrototypeStore()
const route = useRoute()
const router = useRouter()

const emit = defineEmits<{ focusDetail: [] }>()

const facts = computed(() => store.facts)
const emptyList = computed(() => facts.value.emptyList ?? null)

const filterWrap = ref<HTMLElement | null>(null)
const rowsArea = ref<HTMLElement | null>(null)

const query = computed(() => store.filter.trim().toLowerCase())

/** The list's one order, filtered over the name and the description. */
const visibleRows = computed(() => {
  if (query.value === '') return store.inventory
  return store.inventory.filter(
    (skill) =>
      skill.key.includes(query.value) ||
      (skill.description !== undefined && skill.description.toLowerCase().includes(query.value)),
  )
})

const selectedKey = computed(() => {
  const name = route.params.name
  return typeof name === 'string' && name !== '' ? normaliseResourceName(name) : null
})

const rowFor = (key: string): HTMLElement | undefined =>
  [...(rowsArea.value?.querySelectorAll<HTMLElement>('[data-skill-key]') ?? [])].find(
    (element) => element.dataset.skillKey === key,
  )

/** The first `↓` selects the first row; the ends clamp rather than wrap. */
const moveSelection = (delta: 1 | -1): void => {
  const rows = visibleRows.value
  if (rows.length === 0) return

  const current = rows.findIndex((skill) => skill.key === selectedKey.value)
  const nextIndex =
    current === -1
      ? delta === 1
        ? 0
        : rows.length - 1
      : Math.min(Math.max(current + delta, 0), rows.length - 1)
  const next = rows[nextIndex]
  if (next === undefined) return

  void router.replace({ name: 'skill', params: { name: next.key } })
  void nextTick(() => rowFor(next.key)?.focus())
}

const onKeydown = (event: KeyboardEvent): void => {
  if (event.key === 'Enter') {
    // `Return` hands the pane over for scrolling and reading (`skills-ux.md`).
    event.preventDefault()
    emit('focusDetail')
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  moveSelection(event.key === 'ArrowDown' ? 1 : -1)
}

const clearFilter = (): void => {
  store.clearFilter()
  // The button that carried the click is gone once the rows return; the field
  // is the one place that still exists and is what a keyboard user types in.
  void nextTick(() => filterWrap.value?.querySelector<HTMLInputElement>('input')?.focus())
}
</script>
