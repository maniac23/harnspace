import { admits } from '../../../shared/adapters/admits'
import type { AdapterDescriptor } from '../../../shared/adapters/types'
import type { AgentId } from '../../../shared/agents'

/**
 * Whether an Installation row may offer `Remove…`. The affordance is the
 * adapter's own capability (`adapters.md`), never a per-screen guess about the
 * path: a read-only agent's copy is removable only through a row another
 * writable agent reads. Main refuses the same case with `not-permitted`, so
 * hiding the item and refusing the call are one rule.
 */
export const canRemoveInstallation = (adapters: readonly AdapterDescriptor[], agentId: AgentId): boolean => {
  const adapter = adapters.find((candidate) => candidate.agentId === agentId)
  return adapter !== undefined && admits(adapter.capabilities, 'remove-skill')
}
