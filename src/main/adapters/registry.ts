import { AdapterDescriptorSchema } from '../../shared/adapters/schema'
import { claudeCodeDescriptor } from './claude-code/descriptor'
import { normaliseClaudeCodeMcp, readClaudeCodeSource } from './claude-code/codecs'
import { codexDescriptor } from './codex/descriptor'
import { normaliseCodexMcp, readCodexSource } from './codex/codecs'
import { copilotVscodeDescriptor } from './copilot-vscode/descriptor'
import { normaliseCopilotVscodeMcp, readCopilotVscodeSource } from './copilot-vscode/codecs'
import { cursorDescriptor } from './cursor/descriptor'
import { normaliseCursorMcp, readCursorSource } from './cursor/codecs'
import { opencodeDescriptor } from './opencode/descriptor'
import { normaliseOpencodeMcp, readOpencodeSource } from './opencode/codecs'
import type { Adapter } from './types'

/**
 * One frozen array in display order. Importing it validates every descriptor,
 * so a malformed one fails at module load rather than at a user's filesystem.
 */
const defineAdapter = (adapter: Adapter): Adapter => {
  AdapterDescriptorSchema.parse(adapter.descriptor)

  if (typeof adapter.hooks.readSource !== 'function') {
    throw new Error(`${adapter.descriptor.agentId} declares no readSource`)
  }

  const hasMcpSource = adapter.descriptor.sources.some((source) => source.kind === 'mcp')
  const hasMcpNormaliser = typeof adapter.hooks.normaliseMcpEntry === 'function'
  if (hasMcpSource !== hasMcpNormaliser) {
    throw new Error(`${adapter.descriptor.agentId} must have a normaliseMcpEntry exactly when it reads MCP`)
  }

  return Object.freeze(adapter)
}

export const adapters: readonly Adapter[] = Object.freeze([
  defineAdapter({
    descriptor: claudeCodeDescriptor,
    hooks: { readSource: readClaudeCodeSource, normaliseMcpEntry: normaliseClaudeCodeMcp },
  }),
  defineAdapter({
    descriptor: codexDescriptor,
    hooks: { readSource: readCodexSource, normaliseMcpEntry: normaliseCodexMcp },
  }),
  defineAdapter({
    descriptor: opencodeDescriptor,
    hooks: { readSource: readOpencodeSource, normaliseMcpEntry: normaliseOpencodeMcp },
  }),
  defineAdapter({
    descriptor: cursorDescriptor,
    hooks: { readSource: readCursorSource, normaliseMcpEntry: normaliseCursorMcp },
  }),
  defineAdapter({
    descriptor: copilotVscodeDescriptor,
    hooks: { readSource: readCopilotVscodeSource, normaliseMcpEntry: normaliseCopilotVscodeMcp },
  }),
])
