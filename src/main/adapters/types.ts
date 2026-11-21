import type { AgentId } from '../../shared/agents'
import type { AdapterDescriptor, SourceDescriptor, SourceReadResult } from '../../shared/adapters/types'
import type { HomeRoot } from '../paths'
import type { Caps } from '../scan/caps'

/**
 * The code half of `adapters.md`: reads one Source into parsed resources,
 * against the scan's injected home root. A codec never throws for a problem on
 * disk; that is returned as a problem, so one bad skill cannot fail a source.
 */
export interface CodecEnvironment {
  readonly agentId: AgentId
  readonly home: HomeRoot
  /** Injected so a cap test costs a fixture, not ten thousand entries. */
  readonly caps: Caps
}

export type ReadSource = (source: SourceDescriptor, environment: CodecEnvironment) => SourceReadResult

export interface AdapterHooks {
  readonly readSource: ReadSource
}

export interface Adapter {
  readonly descriptor: AdapterDescriptor
  readonly hooks: AdapterHooks
}
