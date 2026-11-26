import { claudeCodeDescriptor } from '../../../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../../../src/main/adapters/codex/descriptor'
import { copilotVscodeDescriptor } from '../../../../src/main/adapters/copilot-vscode/descriptor'
import { cursorDescriptor } from '../../../../src/main/adapters/cursor/descriptor'
import { opencodeDescriptor } from '../../../../src/main/adapters/opencode/descriptor'
import type { AdapterDescriptor, Capabilities } from '../../../../src/shared/adapters/types'
import type { AgentId } from '../../../../src/shared/agents'
import { RESOURCE_KINDS, type HomePath, type ResourceKind, type SourceRole } from '../../../../src/shared/scan'

/**
 * The five agents' descriptors, taken from the registry itself. This page is a
 * docs artefact, not the renderer, and ships nowhere; the descriptors are plain
 * objects that import only shared types, so the page can read the shipping
 * paths and capabilities rather than keep a copy that drifts. The registry
 * itself stays out: it pulls the codecs and their filesystem work.
 *
 * Every source is listed for every agent, whichever way availability or
 * selection is set. A compatibility folder is a source like any other: it has a
 * role, a path and its own Reveal, and dropping it when the agent it belongs to
 * is unknown would hide exactly what the screen exists to show.
 */
export interface AgentSourceFixture {
  readonly id: string
  readonly path: HomePath
  readonly role: SourceRole
}

export interface AgentKindFixture {
  readonly kind: ResourceKind
  readonly sources: readonly AgentSourceFixture[]
}

export interface AgentFixture {
  readonly id: AgentId
  readonly name: string
  readonly roots: readonly HomePath[]
  readonly capabilities: Capabilities
  readonly kinds: readonly AgentKindFixture[]
}

/** Registry order is display order; the screen never sorts. */
const DESCRIPTORS: readonly AdapterDescriptor[] = [
  claudeCodeDescriptor,
  codexDescriptor,
  opencodeDescriptor,
  cursorDescriptor,
  copilotVscodeDescriptor,
]

export const AGENTS: readonly AgentFixture[] = DESCRIPTORS.map((descriptor) => ({
  id: descriptor.agentId,
  name: descriptor.displayName,
  roots: descriptor.rootPath,
  capabilities: descriptor.capabilities,
  kinds: RESOURCE_KINDS.flatMap((kind) => {
    const sources = descriptor.sources
      .filter((source) => source.kind === kind)
      .map(({ id, path, role }) => ({ id, path, role }))
    return sources.length === 0 ? [] : [{ kind, sources }]
  }),
}))

/** Every root the scan looks for, for the none-found zero state. */
export const AGENT_ROOTS: readonly HomePath[] = AGENTS.flatMap((agent) => agent.roots)

export const CAPABILITY_LABEL: Readonly<Record<Capabilities[ResourceKind], string>> = {
  none: 'Not read',
  read: 'Read only',
  'read+write': 'Read and write',
}

/** A read-only row says why it cannot be written, in place (`F-08`). */
export const readOnlyReason = (agent: AgentFixture, kind: ResourceKind): string | null => {
  if (agent.capabilities[kind] !== 'read') return null

  switch (kind) {
    case 'skill':
      return `Read-only: Agent Hub has no writer for ${agent.name}’s skills, so it lists them and never changes them.`
    case 'plugin':
      return 'Read-only: Agent Hub has no plugin writer, so it lists these and never installs, removes or enables one.'
    case 'mcp':
      return 'Read-only: Agent Hub has no MCP writer, so it shows these servers and never edits this configuration.'
  }
}
