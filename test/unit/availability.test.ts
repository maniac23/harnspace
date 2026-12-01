import { rmSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { isAgentAvailable } from '../../src/main/adapters/availability'
import { claudeCodeDescriptor } from '../../src/main/adapters/claude-code/descriptor'
import { codexDescriptor } from '../../src/main/adapters/codex/descriptor'
import { copilotVscodeDescriptor } from '../../src/main/adapters/copilot-vscode/descriptor'
import { createFixtureHome } from '../support/fixture-home'

describe('agent availability', () => {
  it('is true when any descriptor root exists and false when none does', () => {
    const home = createFixtureHome()

    try {
      expect(isAgentAvailable(claudeCodeDescriptor, home.home)).toBe(false)

      home.write('.claude/skills/deploy/SKILL.md', '---\nname: deploy\n---\n')

      expect(isAgentAvailable(claudeCodeDescriptor, home.home)).toBe(true)
      expect(isAgentAvailable(codexDescriptor, home.home)).toBe(false)

      rmSync(join(home.root, '.claude'), { recursive: true, force: true })

      expect(isAgentAvailable(claudeCodeDescriptor, home.home)).toBe(false)
    } finally {
      home.dispose()
    }
  })

  it('resolves every root inside the injected home, including a second compatibility root', () => {
    const home = createFixtureHome()

    try {
      home.write('Library/Application Support/Code/User/settings.json', '{}')

      expect(isAgentAvailable(copilotVscodeDescriptor, home.home)).toBe(true)
    } finally {
      home.dispose()
    }
  })
})
