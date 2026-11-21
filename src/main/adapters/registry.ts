import { AdapterDescriptorSchema } from '../../shared/adapters/schema'
import { claudeCodeDescriptor } from './claude-code/descriptor'
import { readClaudeCodeSource } from './claude-code/codecs'
import { codexDescriptor } from './codex/descriptor'
import { readCodexSource } from './codex/codecs'
import { copilotVscodeDescriptor } from './copilot-vscode/descriptor'
import { readCopilotVscodeSource } from './copilot-vscode/codecs'
import { cursorDescriptor } from './cursor/descriptor'
import { readCursorSource } from './cursor/codecs'
import { opencodeDescriptor } from './opencode/descriptor'
import { readOpencodeSource } from './opencode/codecs'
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

  return Object.freeze(adapter)
}

export const adapters: readonly Adapter[] = Object.freeze([
  defineAdapter({
    descriptor: claudeCodeDescriptor,
    hooks: { readSource: readClaudeCodeSource },
  }),
  defineAdapter({
    descriptor: codexDescriptor,
    hooks: { readSource: readCodexSource },
  }),
  defineAdapter({
    descriptor: opencodeDescriptor,
    hooks: { readSource: readOpencodeSource },
  }),
  defineAdapter({
    descriptor: cursorDescriptor,
    hooks: { readSource: readCursorSource },
  }),
  defineAdapter({
    descriptor: copilotVscodeDescriptor,
    hooks: { readSource: readCopilotVscodeSource },
  }),
])
