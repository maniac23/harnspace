import type { AdapterDescriptor, SourceDescriptor } from './types'

/**
 * The one native skill source a writable agent installs into (`adapters.md`,
 * rule 5). Main and the renderer both need it — the plan targets it, the agent
 * popover shows its path — so it is one function rather than two finders that
 * can disagree.
 */
export const nativeSkillSource = (descriptor: AdapterDescriptor): SourceDescriptor | undefined =>
  descriptor.sources.find((source) => source.kind === 'skill' && source.role === 'native')
