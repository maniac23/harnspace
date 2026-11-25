import type { AgentId } from '../../../../src/shared/agents'
import type { InstallTarget } from '../../../../src/renderer/src/derive/install'
import {
  installationStatusRank,
  type HomePath,
  type InstallationStatus,
  type ProblemCode,
  type SourceRole,
} from '../../../../src/shared/scan'

/**
 * The screen's fixtures: what one completed scan would have produced, and the
 * nine skills `docs/product/skills-ux.md` uses to prove its rules. Chosen to
 * make the states comparable, not to describe any real Mac.
 *
 * A fixture repeats the shapes the shipping derives produce — a Skill status
 * summary, an Installation's captions — because it stands in for the scan; the
 * rules themselves stay in `src/renderer/src/derive/skills.ts`.
 */
export interface ManagedFixture {
  readonly origin: HomePath
  /** The date the app's one formatter would print, kept as text here. */
  readonly installedOn: string
}

export interface InstallationFixture {
  readonly agentId: AgentId
  readonly sourceId: string
  readonly role: SourceRole
  readonly path: HomePath
  readonly status: InstallationStatus
  readonly isShadowed?: true
  readonly identicalTo?: string
  readonly managed?: ManagedFixture
}

export type SkillIcon = 'file' | 'code' | 'upload' | 'component' | 'swap' | 'clock'

export interface SkillFixture {
  /** The normalised name: the row key, the sort key and the route param. */
  readonly key: string
  /** The display spelling, which the list and the pane both show. */
  readonly name: string
  /** The folder's own name, which a target path is built from. */
  readonly folder: string
  /** The row and detail tile's glyph; a skill's body is not read for one. */
  readonly icon: SkillIcon
  /** The one date the detail's Skill details block prints. */
  readonly lastModified: string
  readonly description?: string
  readonly fileCount: number
  /** What the install and remove previews print beside the count. */
  readonly totalBytes: number
  readonly problem?: ProblemCode
  readonly installations: readonly InstallationFixture[]
}

export const AGENT_NAMES: Readonly<Record<AgentId, string>> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  opencode: 'OpenCode',
  cursor: 'Cursor',
  'copilot-vscode': 'Copilot in VS Code',
}

/** The writable agents, in registry order, with the root an install would write into. */
export const WRITABLE_AGENTS = [
  { agentId: 'claude-code', root: '~/.claude/skills' },
  { agentId: 'codex', root: '~/.agents/skills' },
  { agentId: 'opencode', root: '~/.config/opencode/skills' },
] as const satisfies readonly { readonly agentId: AgentId; readonly root: HomePath }[]

/** The folders a completed scan read, one mono line each in the zero state. */
export const FOLDERS: readonly HomePath[] = [
  '~/.claude/skills',
  '~/.agents/skills',
  '~/.config/opencode/skills',
  '~/.cursor/skills',
  '~/.copilot/skills',
]

export const SKILLS: readonly SkillFixture[] = [
  {
    key: 'changelog',
    name: 'changelog',
    folder: 'changelog',
    icon: 'file',
    lastModified: '25 Nov 2026, 16:42',
    description: 'Writes release notes from the commits since the last tag.',
    fileCount: 1,
    totalBytes: 512,
    installations: [
      {
        agentId: 'opencode',
        sourceId: 'opencode-native',
        role: 'native',
        path: '~/.config/opencode/skills/changelog.md',
        status: 'detected',
      },
    ],
  },
  {
    key: 'code-review',
    name: 'code-review',
    folder: 'code-review',
    icon: 'code',
    lastModified: '24 Nov 2026, 09:18',
    description: 'Reviews a diff against the repository’s own standards before it is committed.',
    fileCount: 5,
    totalBytes: 5120,
    installations: [
      {
        agentId: 'claude-code',
        sourceId: 'claude-native',
        role: 'native',
        path: '~/.claude/skills/code-review',
        status: 'drifted',
        managed: { origin: '~/Developer/skills/code-review', installedOn: '28 Oct 2026' },
      },
      {
        agentId: 'opencode',
        sourceId: 'opencode-compat',
        role: 'compat',
        path: '~/.claude/skills/code-review',
        status: 'detected',
      },
      {
        agentId: 'cursor',
        sourceId: 'cursor-compat',
        role: 'compat',
        path: '~/.claude/skills/code-review',
        status: 'detected',
      },
    ],
  },
  {
    key: 'deploy',
    name: 'deploy',
    folder: 'deploy',
    icon: 'upload',
    lastModified: '23 Nov 2026, 14:05',
    description: 'Deploys the current branch to staging and reports the result.',
    fileCount: 7,
    totalBytes: 14336,
    installations: [
      {
        agentId: 'codex',
        sourceId: 'codex-native',
        role: 'native',
        path: '~/.agents/skills/deploy',
        status: 'managed',
        managed: { origin: '~/Developer/skills/deploy', installedOn: '12 Nov 2026' },
      },
      {
        agentId: 'opencode',
        sourceId: 'opencode-compat',
        role: 'compat',
        path: '~/.agents/skills/deploy',
        status: 'detected',
      },
      {
        agentId: 'cursor',
        sourceId: 'cursor-compat',
        role: 'compat',
        path: '~/.agents/skills/deploy',
        status: 'detected',
      },
      {
        agentId: 'copilot-vscode',
        sourceId: 'copilot-compat',
        role: 'compat',
        path: '~/.agents/skills/deploy',
        status: 'detected',
      },
    ],
  },
  {
    key: 'deploy / staging',
    name: 'deploy / staging',
    folder: 'deploy-staging',
    icon: 'upload',
    lastModified: '22 Nov 2026, 11:30',
    description:
      'A staging-only variant kept beside the main deploy skill, with a much longer description so the list has to truncate it somewhere.',
    fileCount: 3,
    totalBytes: 4096,
    installations: [
      {
        agentId: 'codex',
        sourceId: 'codex-native',
        role: 'native',
        path: '~/.agents/skills/deploy-staging',
        status: 'detected',
      },
    ],
  },
  {
    key: 'figma-to-code',
    name: 'figma-to-code',
    folder: 'figma-to-code',
    icon: 'component',
    lastModified: '21 Nov 2026, 18:47',
    description: 'Generates a Vue component from a selected Figma frame.',
    fileCount: 240,
    totalBytes: 61440,
    installations: [
      {
        agentId: 'codex',
        sourceId: 'codex-native',
        role: 'native',
        path: '~/.agents/skills/figma-to-code',
        status: 'managed',
        managed: { origin: '~/Developer/skills/figma-to-code', installedOn: '16 Nov 2026' },
      },
    ],
  },
  {
    key: 'handoff',
    name: 'handoff',
    folder: 'handoff',
    icon: 'swap',
    lastModified: '20 Nov 2026, 10:12',
    fileCount: 2,
    totalBytes: 2048,
    installations: [
      {
        agentId: 'claude-code',
        sourceId: 'claude-native',
        role: 'native',
        path: '~/.claude/skills/handoff',
        status: 'detected',
      },
    ],
  },
  {
    key: 'invoice-parser',
    name: 'invoice-parser',
    folder: 'invoice-parser',
    icon: 'file',
    lastModified: '19 Nov 2026, 16:03',
    description: 'Turns a supplier invoice PDF into a line-item table.',
    fileCount: 4,
    totalBytes: 8192,
    installations: [
      {
        agentId: 'claude-code',
        sourceId: 'claude-native',
        role: 'native',
        path: '~/.claude/skills/invoice-parser',
        status: 'detected',
      },
      {
        agentId: 'cursor',
        sourceId: 'cursor-compat',
        role: 'compat',
        path: '~/.claude/skills/invoice-parser',
        status: 'detected',
        identicalTo: 'Claude Code',
      },
    ],
  },
  {
    key: 'pdf-tools',
    name: 'pdf-tools',
    folder: 'pdf-tools',
    icon: 'file',
    lastModified: '18 Nov 2026, 08:55',
    description: 'Reads, splits and merges PDFs without leaving the terminal.',
    fileCount: 8,
    totalBytes: 10240,
    installations: [
      {
        agentId: 'codex',
        sourceId: 'codex-native',
        role: 'native',
        path: '~/.agents/skills/pdf-tools',
        status: 'managed',
        managed: { origin: '~/Developer/skills/pdf-tools', installedOn: '9 Nov 2026' },
      },
      {
        agentId: 'cursor',
        sourceId: 'cursor-compat',
        role: 'compat',
        path: '~/.agents/skills/pdf-tools',
        status: 'managed',
        isShadowed: true,
      },
      {
        agentId: 'cursor',
        sourceId: 'cursor-native',
        role: 'native',
        path: '~/.cursor/skills/pdf-tools',
        status: 'detected',
      },
    ],
  },
  {
    key: 'release-notes',
    name: 'release-notes',
    folder: 'release-notes',
    icon: 'clock',
    lastModified: '17 Nov 2026, 13:26',
    fileCount: 6,
    totalBytes: 6144,
    problem: 'missing-required-field',
    installations: [
      {
        agentId: 'claude-code',
        sourceId: 'claude-native',
        role: 'native',
        path: '~/.claude/skills/release-notes',
        status: 'broken',
      },
      {
        agentId: 'opencode',
        sourceId: 'opencode-compat',
        role: 'compat',
        path: '~/.claude/skills/release-notes',
        status: 'broken',
      },
    ],
  },
]

/** The list's one order: the normalised name, ascending (`skills-ux.md`). */
export const SKILLS_BY_KEY: readonly SkillFixture[] = [...SKILLS].sort((left, right) =>
  left.key < right.key ? -1 : left.key > right.key ? 1 : 0,
)

/** A Shadowed Installation keeps its status but is not the skill's own count. */
export const liveInstallations = (skill: SkillFixture): readonly InstallationFixture[] =>
  skill.installations.filter((installation) => installation.isShadowed !== true)

/** The row's summary: the worst status among the live Installations. */
export const summaryStatus = (skill: SkillFixture): InstallationStatus =>
  liveInstallations(skill).reduce<InstallationStatus>(
    (worst, installation) =>
      installationStatusRank(installation.status) > installationStatusRank(worst) ? installation.status : worst,
    'detected',
  )

export const agentCount = (skill: SkillFixture): number => liveInstallations(skill).length

/** The first live copy in the scan's order; the meta line's path. */
export const primaryPath = (skill: SkillFixture): HomePath =>
  liveInstallations(skill)[0]?.path ?? skill.installations[0]?.path ?? '~/'

/**
 * Every agent that reads a skills folder, owner included (`adapters.md`). A
 * preview names them because a write into a shared folder changes the skill for
 * every reader; the acting agent is removed from the sentence by the caller.
 */
const FOLDER_READERS: readonly { readonly root: HomePath; readonly readers: readonly AgentId[] }[] = [
  { root: '~/.claude/skills', readers: ['claude-code', 'opencode', 'cursor', 'copilot-vscode'] },
  { root: '~/.agents/skills', readers: ['codex', 'opencode', 'cursor', 'copilot-vscode'] },
  { root: '~/.config/opencode/skills', readers: ['opencode'] },
  { root: '~/.cursor/skills', readers: ['cursor'] },
  { root: '~/.copilot/skills', readers: ['copilot-vscode'] },
]

/** The readers of the folder a target or an Installation path lives in. */
export const readersOfPath = (path: HomePath): readonly AgentId[] =>
  FOLDER_READERS.find((entry) => path === entry.root || path.startsWith(`${entry.root}/`))?.readers ?? []

export const otherReadersFor = (path: HomePath, actingAgent: AgentId): readonly AgentId[] =>
  readersOfPath(path).filter((agentId) => agentId !== actingAgent)

/** The writable agents as the install popover's menu draws them, in registry order. */
export const INSTALL_TARGETS: readonly InstallTarget[] = WRITABLE_AGENTS.map((agent) => ({
  agentId: agent.agentId,
  name: AGENT_NAMES[agent.agentId],
  sourceId: `${agent.agentId}-native`,
  path: agent.root,
  isAvailable: true,
}))

/** The writable agents that do not already hold a live copy, as the card's menu lists them. */
export const copyTargetsFor = (skill: SkillFixture): readonly InstallTarget[] => {
  const liveAgents = new Set(liveInstallations(skill).map((installation) => installation.agentId))
  return INSTALL_TARGETS.filter((target) => !liveAgents.has(target.agentId))
}

/**
 * The remove preview's path list. The count is the fixture's file count, so a
 * 240-file skill draws 240 paths while a seven-file one draws seven; the sheet
 * applies the 200-path cap, not this helper. A flat `.md` skill is one entry:
 * its path is the file, not a directory that contains one.
 */
const CORE_PATHS = ['SKILL.md', 'assets', 'assets/diagram.png', 'examples/usage.md', 'reference.md', 'scripts', 'scripts/run.sh']

export const removePathsFor = (fileCount: number, targetPath: HomePath): readonly HomePath[] => {
  if (targetPath.endsWith('.md')) return [targetPath]
  const paths = Array.from({ length: Math.max(fileCount, 1) }, (_, index): HomePath => {
    const core = CORE_PATHS[index]
    if (core !== undefined) return `${targetPath}/${core}`
    const reference = String(index - CORE_PATHS.length + 1).padStart(3, '0')
    return `${targetPath}/references/ref-${reference}.md`
  })
  // The plan's entries are sorted by path in byte order (`write-path.md`).
  return paths.sort()
}
