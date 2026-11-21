import type { AgentId } from '../../shared/agents'
import type { AdapterDescriptor, SourceDescriptor, SourceReadResult } from '../../shared/adapters/types'
import type { HomeRoot } from '../paths'
import type { Caps } from '../scan/caps'
import type { NormaliseMcpEntry } from './mcp-normaliser'
import type { ReadCache } from './read-cache'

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
  /** Shared by every source in one scan, so a neutral directory is walked once. */
  readonly cache: ReadCache
}

export type ReadSource = (source: SourceDescriptor, environment: CodecEnvironment) => SourceReadResult

export interface AdapterHooks {
  readonly readSource: ReadSource
  /** Required exactly when the descriptor declares an MCP source. */
  readonly normaliseMcpEntry?: NormaliseMcpEntry
}

export interface Adapter {
  readonly descriptor: AdapterDescriptor
  readonly hooks: AdapterHooks
}
