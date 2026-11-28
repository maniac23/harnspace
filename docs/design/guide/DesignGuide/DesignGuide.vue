<template>
  <div class="flex h-screen overflow-hidden">
    <Sidebar nav-label="Sections">
      <template #brand>
        <SidebarBrand name="Graphite & Sage">
          <Sparkles :size="16" :stroke-width="1.5" aria-hidden="true" />
        </SidebarBrand>
      </template>
      <template #search>
        <SearchField v-model="navQuery" placeholder="Find a section" shortcut="⌘K" />
      </template>
      <SidebarGroup v-for="group in groups" :key="group" :label="group">
        <template v-if="visibleSections.some((section) => section.group === group)">
          <GuideNavItem
            v-for="section in visibleSections.filter((entry) => entry.group === group)"
            :id="section.id"
            :key="section.id"
            :label="section.label"
          />
        </template>
      </SidebarGroup>
      <template #footer>
        <SidebarFooter
          :status="`base · ${theme}`"
          :action-label="theme === 'light' ? 'Dark' : 'Light'"
          :action-title="theme === 'light' ? 'Use the dark theme' : 'Use the light theme'"
          variant="ghost"
          @action="toggle"
        >
          <template #icon>
            <Moon v-if="theme === 'light'" :stroke-width="1.5" aria-hidden="true" />
            <Sun v-else :stroke-width="1.5" aria-hidden="true" />
          </template>
        </SidebarFooter>
      </template>
    </Sidebar>

    <main class="min-w-0 flex-1 overflow-y-auto bg-canvas" data-audit>
      <div class="mx-auto max-w-5xl px-8 py-8">
        <PageHeader>
          <template #breadcrumbs>Design system <span class="px-1.5">›</span> Graphite &amp; Sage</template>
          <template #title>Design system</template>
          <template #description> One sage accent, hairline edges, two themes. Values live in tokens.json. </template>
          <template #actions>
            <Button size="lg" @click="isDialogOpen = true">
              <Plus :stroke-width="1.5" aria-hidden="true" />
              Install skill
            </Button>
          </template>
        </PageHeader>

        <GuideSection id="overview" title="Overview" note="A cool neutral interface with one desaturated sage accent.">
          <p class="max-w-2xl text-body text-ink-muted">
            Hierarchy comes from surface, border and type, not from hue. The accent marks an action; status colours
            appear only when something needs attention. Every surface exists in light and dark, and the macOS chrome is
            presentational only — it belongs to the host shell.
          </p>
          <div class="mt-5 grid grid-cols-3 gap-3">
            <Card title="Principles">
              <ul class="space-y-1.5 text-base text-ink-muted">
                <li>One accent, never decorative</li>
                <li>Hairlines before shadows</li>
                <li>Glass only where the desktop shows</li>
                <li>Measured, not asserted</li>
              </ul>
            </Card>
            <Card title="Type">
              <p class="text-base text-ink-muted">
                System families only. The token scale carries each step's weight, and numbers a user compares use
                tabular figures.
              </p>
            </Card>
            <Card title="Motion">
              <p class="text-base text-ink-muted">
                Colour, background, border and opacity animate — never layout, except the sidebar’s own width and inset.
                Reduced motion collapses every duration to zero.
              </p>
            </Card>
          </div>
        </GuideSection>

        <GuideSection id="colour" title="Colour" note="Semantic roles only. A raw value never appears in a component.">
          <div v-for="group in colourGroups" :key="group.title" class="mb-5 last:mb-0">
            <p class="ds-overline mb-2">{{ group.title }}</p>
            <div class="grid grid-cols-4 gap-2">
              <ColourSwatch v-for="entry in group.tokens" :key="entry" :name="entry" />
            </div>
          </div>
        </GuideSection>

        <GuideSection
          id="contrast"
          title="Contrast"
          note="WCAG 2.2, measured from this stylesheet; the same pairs fail the build in the unit test."
        >
          <ContrastTable />
        </GuideSection>

        <GuideSection
          id="type"
          title="Typography"
          note="System UI and mono families. The heaviest weight is reserved for titles and section labels."
        >
          <div class="rounded-card border border-border bg-surface">
            <div
              v-for="step in typeSteps"
              :key="step.name"
              class="flex items-baseline justify-between gap-6 border-b border-border px-5 py-3 last:border-b-0"
            >
              <div class="w-40 shrink-0">
                <p class="text-base font-medium text-ink">{{ step.name }}</p>
                <p class="text-small text-ink-subtle">{{ step.role }}</p>
              </div>
              <p
                class="min-w-0 truncate text-ink"
                :class="step.name === 'overline' ? 'uppercase tracking-overline' : ''"
                :style="{ font: `var(--ds-type-${step.name})` }"
              >
                {{ step.sample }}
              </p>
            </div>
          </div>
        </GuideSection>

        <GuideSection
          id="space"
          title="Space & radius"
          note="One spacing scale and one radius scale; every step is a token."
        >
          <div class="rounded-card border border-border bg-surface p-5">
            <p class="ds-overline mb-3">Space</p>
            <div class="space-y-1.5">
              <div v-for="step in spaceSteps" :key="step" class="flex items-center gap-3">
                <span class="ds-tabular w-10 text-right text-small text-ink-subtle">{{ step }}</span>
                <span class="h-2 rounded-pill bg-accent" :style="{ width: `var(--ds-space-${step})` }" />
                <span class="text-mono text-ink-subtle">space-{{ step }}</span>
              </div>
            </div>
          </div>

          <div class="mt-3 grid grid-cols-6 gap-2">
            <div v-for="radius in radii" :key="radius.token" class="rounded-card border border-border bg-surface p-3">
              <div
                class="mb-2 h-10 border border-input bg-accent-tint"
                :style="{ borderRadius: `var(--ds-${radius.token})` }"
              />
              <p class="text-small text-ink">{{ radius.role }}</p>
              <p class="text-caption text-ink-subtle">{{ radius.token }}</p>
            </div>
          </div>

          <div class="mt-3 grid grid-cols-3 gap-3">
            <div
              v-for="elevation in elevations"
              :key="elevation.label"
              class="rounded-card bg-surface-raised p-4"
              :class="elevation.className"
            >
              <p class="text-base font-medium text-ink">{{ elevation.label }}</p>
              <p class="text-small text-ink-subtle">{{ elevation.note }}</p>
            </div>
          </div>

          <div class="mt-3 grid grid-cols-4 gap-3">
            <div v-for="motion in motions" :key="motion.label" class="rounded-card border border-border bg-surface p-3">
              <p class="text-base text-ink">{{ motion.label }}</p>
              <p class="text-small text-ink-subtle">{{ motion.use }}</p>
            </div>
          </div>
        </GuideSection>

        <GuideSection
          id="chrome"
          title="Window & glass"
          note="The sidebar is glass; content panes are opaque. The host supplies the desktop."
        >
          <div class="grid grid-cols-2 gap-3">
            <div class="rounded-card border border-border bg-surface p-5">
              <p class="ds-overline mb-3">Native vibrancy</p>
              <p class="text-base text-ink-muted">
                In Electron the sidebar paints no background and the window's vibrancy material does the work; the
                material is chosen per resolved theme. Content panes stay opaque, and only ink is guaranteed on glass.
              </p>
              <p class="mt-2 text-mono text-ink-subtle">glass.vibrancy</p>
            </div>
            <div class="rounded-card border border-border bg-accent-tint p-5">
              <GlassPanel>
                <p class="text-base font-medium text-ink">Glass</p>
                <p class="mt-1 text-small text-ink">
                  Overlays only: a tint, a blur and a half-pixel hairline over the scrim. Never glass over content.
                </p>
              </GlassPanel>
            </div>
          </div>
        </GuideSection>

        <GuideSection id="buttons" title="Buttons" note="Pill; primary sage, hairlines for the rest.">
          <div class="flex flex-wrap items-center gap-2">
            <Button size="lg">Install skill</Button>
            <Button size="lg" variant="outline">Reveal in Finder</Button>
            <Button size="lg" variant="secondary">Cancel</Button>
            <Button size="lg" variant="ghost">More</Button>
            <Button size="lg" variant="destructive">Remove…</Button>
            <Button size="lg" disabled>Unavailable</Button>
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <Button size="sm">sm</Button>
            <Button size="md">md</Button>
            <Button size="lg">lg</Button>
            <Button variant="secondary" size="sm">
              <RefreshCw :stroke-width="1.5" aria-hidden="true" />
              Rescan
            </Button>
            <Button variant="ghost" size="sm" aria-label="More actions">
              <Ellipsis :stroke-width="1.5" aria-hidden="true" />
            </Button>
          </div>
        </GuideSection>

        <GuideSection
          id="fields"
          title="Fields"
          note="A control boundary is a measured pair; the focus ring is drawn once."
        >
          <div class="grid grid-cols-2 gap-3">
            <Input placeholder="Filter skills by name or description" />
            <SearchField placeholder="Search" />
            <SearchField v-model="fieldQuery" size="lg" placeholder="Search skills…" shortcut="⌘K" />
            <Select>
              <option>System</option>
              <option>Light</option>
              <option>Dark</option>
            </Select>
          </div>
          <Card class="mt-3">
            <div class="divide-y divide-border">
              <FormRow label="Theme" hint="Follows the system unless you pick one.">
                <Select class="w-56">
                  <option>System</option>
                  <option>Light</option>
                  <option>Dark</option>
                </Select>
              </FormRow>
              <FormRow label="Skills folder" hint="~/.claude/skills">
                <Button variant="secondary" size="md">Reveal in Finder</Button>
              </FormRow>
            </div>
          </Card>
        </GuideSection>

        <GuideSection
          id="status"
          title="Status"
          note="Installed and available may take a pill; a skill status is a label with a shape."
        >
          <div class="flex flex-wrap items-center gap-6 rounded-card border border-border bg-surface px-5 py-4">
            <StatusLabel>Managed</StatusLabel>
            <StatusLabel>Detected · same content</StatusLabel>
            <StatusLabel tone="drifted" icon="info">Drifted</StatusLabel>
            <StatusLabel tone="broken" icon="warning">Broken</StatusLabel>
            <StatusLabel icon="check">Read</StatusLabel>
            <StatusLabel tone="subtle">Not selected</StatusLabel>
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-3">
            <Pill variant="ok" size="md" dot>Installed</Pill>
            <Pill variant="neutral" size="md">Available</Pill>
            <Pill variant="skill">Skill</Pill>
          </div>
        </GuideSection>

        <GuideSection
          id="rows"
          title="List rows"
          note="Height follows content: name, description, status, trailing action. One surface follows the pointer."
        >
          <Card>
            <RowHighlight class="-mx-2">
              <div class="divide-y divide-border">
                <ListRow is-highlightable>
                  <template #name>deploy</template>
                  <template #description>Ship a release to staging and production.</template>
                  <template #status><StatusLabel>Managed</StatusLabel></template>
                  <template #trailing>
                    <ChevronRight class="text-ink-subtle" :size="14" :stroke-width="1.5" aria-hidden="true" />
                  </template>
                </ListRow>
                <ListRow is-highlightable>
                  <template #name>code-review</template>
                  <template #description>Review a diff against the repo's standards.</template>
                  <template #status>
                    <StatusLabel tone="drifted" icon="info">Drifted</StatusLabel>
                  </template>
                  <template #trailing>
                    <ChevronRight class="text-ink-subtle" :size="14" :stroke-width="1.5" aria-hidden="true" />
                  </template>
                </ListRow>
                <ListRow is-highlightable>
                  <template #name>release-notes</template>
                  <template #description>No description</template>
                  <template #status>
                    <StatusLabel tone="broken" icon="warning">Broken</StatusLabel>
                  </template>
                  <template #trailing>
                    <ChevronRight class="text-ink-subtle" :size="14" :stroke-width="1.5" aria-hidden="true" />
                  </template>
                </ListRow>
              </div>
            </RowHighlight>
          </Card>

          <div class="mt-3 space-y-1">
            <ListRow class="rounded-card bg-surface">
              <template #leading>
                <IconTile><Atom :size="16" :stroke-width="1.5" aria-hidden="true" /></IconTile>
              </template>
              <template #name>React Best Practices</template>
              <template #meta>Cursor · VS Code</template>
              <template #status><Pill variant="ok" dot>Installed</Pill></template>
              <template #trailing>
                <Button variant="ghost" size="sm" aria-label="More for React Best Practices">
                  <Ellipsis :stroke-width="1.5" aria-hidden="true" />
                </Button>
              </template>
            </ListRow>
            <ListRow class="rounded-card bg-surface">
              <template #leading>
                <IconTile><GitBranch :size="16" :stroke-width="1.5" aria-hidden="true" /></IconTile>
              </template>
              <template #name>Git Workflow</template>
              <template #meta>Available for all agents</template>
              <template #status><Pill variant="ok" dot>Installed</Pill></template>
              <template #trailing>
                <Button variant="ghost" size="sm" aria-label="More for Git Workflow">
                  <Ellipsis :stroke-width="1.5" aria-hidden="true" />
                </Button>
              </template>
            </ListRow>
            <ListRow class="rounded-card bg-surface">
              <template #leading>
                <IconTile><FlaskConical :size="16" :stroke-width="1.5" aria-hidden="true" /></IconTile>
              </template>
              <template #name>Testing Strategy</template>
              <template #meta>Codex · OpenCode</template>
              <template #status><Pill variant="ok" dot>Installed</Pill></template>
              <template #trailing>
                <Button variant="ghost" size="sm" aria-label="More for Testing Strategy">
                  <Ellipsis :stroke-width="1.5" aria-hidden="true" />
                </Button>
              </template>
            </ListRow>
          </div>
        </GuideSection>

        <GuideSection id="cards" title="Count cards" note="One neutral tile each · no multi-hue · tabular numbers.">
          <div class="grid grid-cols-4 gap-3">
            <CountCard label="Skill installations" :value="128" caption="across selected agents">
              <template #icon><FileText :size="16" :stroke-width="1.5" aria-hidden="true" /></template>
            </CountCard>
            <CountCard label="Plugins" :value="9" caption="read-only">
              <template #icon><Box :size="16" :stroke-width="1.5" aria-hidden="true" /></template>
            </CountCard>
            <CountCard label="MCP entries" :value="17" caption="4 hidden values">
              <template #icon><Network :size="16" :stroke-width="1.5" aria-hidden="true" /></template>
            </CountCard>
            <CountCard label="Agents available" :value="4" caption="of 5 selected">
              <template #icon><Bot :size="16" :stroke-width="1.5" aria-hidden="true" /></template>
            </CountCard>
          </div>
        </GuideSection>

        <GuideSection
          id="table"
          title="Table"
          note="Marks in the column header, presence in the cell. Never a coloured cell."
        >
          <div class="overflow-hidden rounded-card border border-border bg-surface">
            <table class="w-full text-left">
              <thead class="border-b border-border">
                <tr class="text-small text-ink-subtle">
                  <th class="px-4 py-2 font-medium">Server</th>
                  <th class="w-28 px-4 py-2 font-medium">macOS</th>
                  <th class="w-28 px-4 py-2 font-medium">Linux</th>
                  <th class="w-28 px-4 py-2 font-medium">Web</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in tableRows" :key="row.server" class="border-b border-border last:border-b-0">
                  <td class="px-4 py-2 text-base text-ink">{{ row.server }}</td>
                  <td v-for="(present, index) in row.agents" :key="`${row.server}-${index}`" class="px-4 py-2">
                    <Check
                      v-if="present"
                      class="text-ink-muted"
                      :size="14"
                      :stroke-width="1.5"
                      :aria-label="`present on ${tableAgents[index]}`"
                    />
                    <span v-else class="text-ink-subtle">—</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </GuideSection>

        <GuideSection
          id="notices"
          title="Notices and empty state"
          note="Persistent, never a toast · zero always carries a reason."
        >
          <Notice>
            One skill source could not be read. Claude's ~/.claude/skills is unreadable, so this list may be incomplete.
            <template #action>
              <Button variant="secondary" size="sm">Reveal</Button>
            </template>
          </Notice>
          <Notice class="mt-3" tone="broken">
            The restore did not finish.
            <span class="text-ink-muted">The backup and the installation are unchanged.</span>
          </Notice>
          <Notice class="mt-3" tone="neutral">
            Codex reads the same folder, so installing once covers both agents.
          </Notice>
          <EmptyState class="mt-3">
            <template #icon><FileText :size="20" :stroke-width="1.5" aria-hidden="true" /></template>
            <template #title>No skills found</template>
            <template #description>
              Nothing in the five agents' skill folders. Install one from a local directory, or rescan after adding one.
            </template>
            <template #action>
              <Button variant="secondary" size="md">
                <RefreshCw :stroke-width="1.5" aria-hidden="true" />
                Rescan
              </Button>
            </template>
          </EmptyState>
        </GuideSection>

        <GuideSection
          id="progress"
          title="Progress and shell"
          note="One indeterminate bar · the failure banner belongs to the shell."
        >
          <div class="flex flex-col gap-2">
            <p class="text-small text-ink-muted">Scanning…</p>
            <div class="w-64"><ProgressBar /></div>
          </div>
          <ScanFailureBanner class="mt-5" />
        </GuideSection>

        <GuideSection
          id="overlays"
          title="Overlays"
          note="Glass over scrim · the native dialog brings Esc and the focus trap."
        >
          <div class="grid grid-cols-[auto_1fr] items-start gap-6">
            <div class="space-y-2">
              <Button @click="isDialogOpen = true">Open dialog</Button>
              <p class="text-small text-ink-subtle">A native &lt;dialog&gt; in the top layer.</p>
            </div>
            <Menu>
              <MenuItem>Install to Claude Code</MenuItem>
              <MenuItem>Install to Codex</MenuItem>
              <MenuItem disabled>Cursor — read-only, cannot install</MenuItem>
            </Menu>
          </div>
          <Dialog v-model:open="isDialogOpen">
            <template #title>Install skill</template>
            Preview of what will be written, to which agent, and which other agents read the same folder.
            <p class="mt-2 font-mono text-mono text-ink-subtle">~/.claude/skills/deploy/SKILL.md</p>
            <template #footer>
              <Button variant="ghost" size="lg" @click="isDialogOpen = false">Cancel</Button>
              <Button size="lg" @click="isDialogOpen = false">Install</Button>
            </template>
          </Dialog>
        </GuideSection>

        <GuideSection id="icons" title="Icons" note="Lucide, one stroke weight. Sizes and mark rules are icons.md's.">
          <div class="flex flex-wrap items-end gap-6 rounded-card border border-border bg-surface p-5">
            <div v-for="size in iconSizes" :key="size" class="flex flex-col items-center gap-2">
              <Search class="text-ink-muted" :size="size" :stroke-width="1.5" aria-hidden="true" />
              <span class="ds-tabular text-small text-ink-subtle">{{ size }}</span>
            </div>
          </div>

          <div class="mt-3 flex flex-wrap gap-2">
            <div
              v-for="icon in iconSet"
              :key="icon.label"
              class="flex items-center gap-2 rounded-card border border-border bg-surface px-3 py-2"
            >
              <component
                :is="icon.component"
                class="text-ink-muted"
                :size="16"
                :stroke-width="1.5"
                aria-hidden="true"
              />
              <span class="text-small text-ink">{{ icon.label }}</span>
            </div>
          </div>

          <div class="mt-3 rounded-card border border-border bg-surface p-5">
            <p class="ds-overline mb-4">Agent marks</p>
            <div class="flex flex-wrap items-end gap-6">
              <div v-for="mark in marks" :key="mark.label" class="flex flex-col items-center gap-2">
                <img
                  :src="mark.src"
                  :alt="`${mark.label} mark`"
                  class="object-contain"
                  :style="{ width: `${mark.size}px` }"
                />
                <span class="text-small text-ink-subtle">{{ mark.label }}</span>
              </div>
            </div>
            <p class="mt-4 max-w-xl text-small text-ink-subtle">
              Vendored upstream files, never recoloured. OpenCode's mark is drawn one step below the glyphs because its
              asset paints a full-bleed chip rather than a glyph.
            </p>
          </div>
        </GuideSection>

        <p class="border-t border-border py-6 text-small text-ink-subtle">
          Contrast is measured from this stylesheet, so the page reports a failure when a token fails.
        </p>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import {
  Atom,
  Box,
  Bot,
  Check,
  ChevronRight,
  Ellipsis,
  FileText,
  FlaskConical,
  Folder,
  GitBranch,
  LayoutGrid,
  Moon,
  Network,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
} from '@lucide/vue'
import { storeToRefs } from 'pinia'
import { computed, ref } from 'vue'

import claudeCode from '@/assets/agents/claude-code.svg'
import codexOnDark from '@/assets/agents/codex-on-dark.svg'
import codexOnLight from '@/assets/agents/codex-on-light.svg'
import copilotOnDark from '@/assets/agents/copilot-on-dark.svg'
import copilotOnLight from '@/assets/agents/copilot-on-light.svg'
import cursorOnDark from '@/assets/agents/cursor-on-dark.svg'
import cursorOnLight from '@/assets/agents/cursor-on-light.svg'
import openCode from '@/assets/agents/opencode.svg'
import ScanFailureBanner from '@/components/ScanFailureBanner/ScanFailureBanner.vue'
import Button from '@/components/ui/Button/Button.vue'
import Card from '@/components/ui/Card/Card.vue'
import CountCard from '@/components/ui/CountCard/CountCard.vue'
import Dialog from '@/components/ui/Dialog/Dialog.vue'
import EmptyState from '@/components/ui/EmptyState/EmptyState.vue'
import FormRow from '@/components/ui/FormRow/FormRow.vue'
import IconTile from '@/components/ui/IconTile/IconTile.vue'
import Input from '@/components/ui/Input/Input.vue'
import ListRow from '@/components/ui/ListRow/ListRow.vue'
import Menu from '@/components/ui/Menu/Menu.vue'
import MenuItem from '@/components/ui/MenuItem/MenuItem.vue'
import Notice from '@/components/ui/Notice/Notice.vue'
import PageHeader from '@/components/ui/PageHeader/PageHeader.vue'
import Pill from '@/components/ui/Pill/Pill.vue'
import ProgressBar from '@/components/ui/ProgressBar/ProgressBar.vue'
import RowHighlight from '@/components/ui/RowHighlight/RowHighlight.vue'
import SearchField from '@/components/ui/SearchField/SearchField.vue'
import Select from '@/components/ui/Select/Select.vue'
import Sidebar from '@/components/ui/Sidebar/Sidebar.vue'
import SidebarBrand from '@/components/ui/SidebarBrand/SidebarBrand.vue'
import SidebarFooter from '@/components/ui/SidebarFooter/SidebarFooter.vue'
import SidebarGroup from '@/components/ui/SidebarGroup/SidebarGroup.vue'
import StatusLabel from '@/components/ui/StatusLabel/StatusLabel.vue'

import ColourSwatch from '../ColourSwatch/ColourSwatch.vue'
import ContrastTable from '../ContrastTable/ContrastTable.vue'
import GlassPanel from '../GlassPanel/GlassPanel.vue'
import GuideNavItem from '../GuideNavItem/GuideNavItem.vue'
import GuideSection from '../GuideSection/GuideSection.vue'
import { useGuideThemeStore } from '../useGuideTheme'

const guideTheme = useGuideThemeStore()
const { theme } = storeToRefs(guideTheme)
const { toggle } = guideTheme

const sections = [
  { id: 'overview', label: 'Overview', group: 'Guide' },
  { id: 'colour', label: 'Colour', group: 'Foundations' },
  { id: 'contrast', label: 'Contrast', group: 'Foundations' },
  { id: 'type', label: 'Typography', group: 'Foundations' },
  { id: 'space', label: 'Space & radius', group: 'Foundations' },
  { id: 'chrome', label: 'Window & glass', group: 'Foundations' },
  { id: 'buttons', label: 'Buttons', group: 'Components' },
  { id: 'fields', label: 'Fields', group: 'Components' },
  { id: 'status', label: 'Status', group: 'Components' },
  { id: 'rows', label: 'List rows', group: 'Components' },
  { id: 'cards', label: 'Count cards', group: 'Components' },
  { id: 'table', label: 'Table', group: 'Components' },
  { id: 'notices', label: 'Notices & empty', group: 'Components' },
  { id: 'progress', label: 'Progress & shell', group: 'Components' },
  { id: 'overlays', label: 'Overlays', group: 'Components' },
  { id: 'icons', label: 'Icons', group: 'Components' },
]

const groups = ['Guide', 'Foundations', 'Components']

const navQuery = ref('')
const fieldQuery = ref('')
const visibleSections = computed(() => {
  const needle = navQuery.value.trim().toLowerCase()
  if (!needle) return sections
  return sections.filter((section) => section.label.toLowerCase().includes(needle))
})

const isDialogOpen = ref(false)

const colourGroups = [
  {
    title: 'Surfaces and lines',
    tokens: ['canvas', 'surface', 'surface-raised', 'border', 'border-strong', 'border-control'],
  },
  { title: 'Text', tokens: ['text', 'text-muted', 'text-subtle'] },
  {
    title: 'Accent',
    tokens: ['accent', 'accent-hover', 'accent-press', 'accent-strong', 'accent-tint', 'on-accent'],
  },
  {
    title: 'Status',
    tokens: [
      'status-ok',
      'status-ok-dot',
      'status-ok-tint',
      'status-drifted',
      'status-drifted-tint',
      'status-broken',
      'status-broken-tint',
    ],
  },
  { title: 'Glass and scrim', tokens: ['glass-tint', 'glass-sidebar', 'glass-hairline', 'scrim'] },
]

const typeSteps = [
  { name: 'display', role: 'count, empty-state hero', sample: '128' },
  { name: 'title-1', role: 'screen title', sample: 'Skills' },
  { name: 'title-2', role: 'section header', sample: 'Cross-agent table' },
  { name: 'title-3', role: 'detail and card title', sample: 'Vue Guidelines' },
  { name: 'body', role: 'long descriptions', sample: 'Guidelines for Vue development and project conventions.' },
  { name: 'body-medium', role: 'dialog body, lede', sample: 'Install this skill to one agent at a time.' },
  { name: 'base', role: 'rows, labels, controls', sample: 'Git Workflow' },
  { name: 'base-medium', role: 'row names, active nav', sample: 'React Best Practices' },
  { name: 'small', role: 'metadata, hints', sample: 'Claude Code · Codex' },
  { name: 'caption', role: 'chips, metadata', sample: 'Managed' },
  { name: 'overline', role: 'uppercase section labels', sample: 'Installations' },
  { name: 'mono', role: 'paths and hashes', sample: '~/.claude/skills/deploy' },
]

const spaceSteps = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

const radii = [
  { token: 'radius-control', role: 'control' },
  { token: 'radius-row', role: 'row, field' },
  { token: 'radius-card', role: 'card' },
  { token: 'radius-popover', role: 'popover' },
  { token: 'radius-sheet', role: 'sheet' },
  { token: 'radius-pill', role: 'pill' },
]

const elevations = [
  { label: 'flat', className: 'shadow-flat', note: 'inset hairline, no light' },
  { label: 'popover', className: 'shadow-popover', note: 'menus, palettes' },
  { label: 'sheet', className: 'shadow-sheet', note: 'dialogs, the window' },
]

const motions = [
  { label: 'fast', use: 'hover, press' },
  { label: 'base', use: 'popover, theme' },
  { label: 'highlight', use: 'the shared hover surface' },
  { label: 'large', use: 'dialog, panel' },
  { label: 'shell', use: 'the sidebar rail' },
  { label: 'max', use: 'ceiling' },
]

const tableAgents = ['macOS', 'Linux', 'Web']
const tableRows = [
  { server: 'github', agents: [true, false, true] },
  { server: 'filesystem', agents: [true, true, false] },
  { server: 'notion', agents: [false, false, true] },
]

const iconSizes = [14, 16, 20, 22]

const iconSet = [
  { label: 'LayoutGrid', component: LayoutGrid },
  { label: 'Sparkles', component: Sparkles },
  { label: 'Box', component: Box },
  { label: 'Network', component: Network },
  { label: 'Bot', component: Bot },
  { label: 'Folder', component: Folder },
  { label: 'GitBranch', component: GitBranch },
  { label: 'Atom', component: Atom },
  { label: 'FlaskConical', component: FlaskConical },
  { label: 'Search', component: Search },
  { label: 'Ellipsis', component: Ellipsis },
]

const marks = computed(() => {
  const isDark = theme.value === 'dark'
  return [
    { label: 'Claude Code', src: claudeCode, size: 20 },
    { label: 'Codex', src: isDark ? codexOnDark : codexOnLight, size: 20 },
    { label: 'OpenCode', src: openCode, size: 16 },
    { label: 'Cursor', src: isDark ? cursorOnDark : cursorOnLight, size: 20 },
    { label: 'GitHub Copilot', src: isDark ? copilotOnDark : copilotOnLight, size: 20 },
  ]
})
</script>
