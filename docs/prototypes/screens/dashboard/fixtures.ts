import type { AgentId } from '../../../../src/shared/agents'
import type { HomePath, ProblemCode, ResourceKind } from '../../../../src/shared/scan'
import type { AttentionRow } from '@/derive/attention'
import { problemCodeCopy } from '@/derive/problem-copy'
import { RESOURCE_KIND_LABELS } from '@/derive/resource-kinds'

/**
 * The screen's fixtures: what one completed scan would have produced. Chosen to
 * make the states comparable, not to describe any real Mac.
 */

/** The folders a scan reads: each selected agent's root, one line of copy. */
export const FOLDERS = [
  '~/.claude',
  '~/.codex',
  '~/.config/opencode',
  '~/.cursor',
  '~/.copilot',
  '~/Library/Application Support/Code/User',
] as const

/** Counts across the five selected agents. */
export const COUNTS = { skill: 43, plugin: 8, mcp: 11 } as const
export const AVAILABLE = 4
export const SELECTED = 5

/**
 * The attention list's link contract is `dashboard-ux.md`'s: the href names the
 * Installation by normalised name and `?agent=&source=`, never an opaque id and
 * never a path. A fixture repeats the shape because it stands in for the scan;
 * the shipping `deriveAttentionSurface` owns the rule in the app.
 */
const hrefFor = (kind: ResourceKind, name: string, agent: AgentId, source: string): string => {
  const encoded = encodeURIComponent(name)
  const query = `agent=${encodeURIComponent(agent)}&source=${encodeURIComponent(source)}`
  switch (kind) {
    case 'skill':
      return `/skills/${encoded}?${query}`
    case 'mcp':
      return `/mcp/${encoded}?${query}`
    case 'plugin':
      return `/plugins?${query}`
  }
}

interface FixtureRow {
  readonly kind: ResourceKind
  readonly status: 'broken' | 'drifted'
  readonly name: string
  readonly agent: AgentId
  readonly agentName: string
  readonly source: string
  readonly path: HomePath
  readonly problem?: ProblemCode
}

const attentionRow = (fixture: FixtureRow): AttentionRow => ({
  key: `${fixture.agent}\0${fixture.source}\0${fixture.kind}\0${fixture.name}\0${fixture.path}`,
  agentId: fixture.agent,
  agentName: fixture.agentName,
  sourceId: fixture.source,
  kind: fixture.kind,
  kindLabel: RESOURCE_KIND_LABELS[fixture.kind],
  name: fixture.name,
  status: fixture.status,
  path: fixture.path,
  href: hrefFor(fixture.kind, fixture.name, fixture.agent, fixture.source),
  ...(fixture.problem === undefined ? {} : { problemMessage: problemCodeCopy(fixture.problem, fixture.kind) }),
})

// Broken first, then Drifted, then registry order, then name — the order
// `deriveAttentionSurface` produces. A Drifted Installation has no problem
// message (`dashboard-ux.md`).
const buildTools = attentionRow({
  kind: 'plugin',
  status: 'broken',
  name: 'build-tools',
  agent: 'claude-code',
  agentName: 'Claude Code',
  source: 'plugins-root',
  path: '~/.claude/plugins/build-tools',
  problem: 'parse-error',
})

const releaseNotes = attentionRow({
  kind: 'skill',
  status: 'broken',
  name: 'release-notes',
  agent: 'claude-code',
  agentName: 'Claude Code',
  source: 'skills-native',
  path: '~/.claude/skills/release-notes',
  problem: 'missing-required-field',
})

const changelog = attentionRow({
  kind: 'skill',
  status: 'broken',
  name: 'changelog',
  agent: 'opencode',
  agentName: 'OpenCode',
  source: 'skills-native',
  path: '~/.config/opencode/skills/changelog',
  problem: 'missing-manifest',
})

const linear = attentionRow({
  kind: 'mcp',
  status: 'broken',
  name: 'linear',
  agent: 'opencode',
  agentName: 'OpenCode',
  source: 'mcp-native-jsonc',
  path: '~/.config/opencode/opencode.jsonc',
  problem: 'entry-invalid',
})

const codeReview = attentionRow({
  kind: 'skill',
  status: 'drifted',
  name: 'code-review',
  agent: 'claude-code',
  agentName: 'Claude Code',
  source: 'skills-native',
  path: '~/.claude/skills/code-review',
})

const filesystem = attentionRow({
  kind: 'mcp',
  status: 'drifted',
  name: 'filesystem',
  agent: 'codex',
  agentName: 'Codex',
  source: 'mcp-native',
  path: '~/.codex/config.toml',
})

const deployStaging = attentionRow({
  kind: 'skill',
  status: 'drifted',
  name: 'deploy-staging',
  agent: 'opencode',
  agentName: 'OpenCode',
  source: 'skills-compat-agents',
  path: '~/.agents/skills/deploy-staging',
})

const pdfTools = attentionRow({
  kind: 'skill',
  status: 'drifted',
  name: 'pdf-tools',
  agent: 'cursor',
  agentName: 'Cursor',
  source: 'skills-native',
  path: '~/.cursor/skills/pdf-tools',
})

/** The ordinary landing state: two Broken and one Drifted. */
export const ATTENTION_ROWS: readonly AttentionRow[] = [releaseNotes, linear, codeReview]

/** A real home's worth of rows, in the same order. */
export const HEAVY_ROWS: readonly AttentionRow[] = [
  buildTools,
  releaseNotes,
  changelog,
  linear,
  codeReview,
  filesystem,
  deployStaging,
  pdfTools,
]
