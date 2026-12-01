import type { HomePath, Installation } from '../../../shared/scan'

/**
 * The path of the copy that takes precedence over a Shadowed Installation.
 * The caller passes a group already narrowed to one agent, kind and normalised
 * name, because `shadowedBy` names a source and a source can hold many names.
 */
export const precedencePathOf = (shadowed: Installation, group: readonly Installation[]): HomePath | undefined => {
  if (shadowed.shadowedBy === undefined) return undefined
  return group.find((candidate) => candidate.agentId === shadowed.agentId && candidate.sourceId === shadowed.shadowedBy)
    ?.resourcePath
}
