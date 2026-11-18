import { describe, expect, it } from 'vitest'

import { logPath } from '../../src/main/diagnostics/paths'
import { createHomeRoot } from '../../src/main/paths'

const home = createHomeRoot('/Users/ana')

describe('a path in a log line', () => {
  it('keeps the real name inside the home, so a snapshot points at a file', () => {
    expect(logPath('/Users/ana/.agents/skills/deploy', home, 'index')).toBe('~/.agents/skills/deploy')
  })

  it('writes the root itself as a bare tilde', () => {
    expect(logPath('/Users/ana', home, 'index')).toBe('~')
  })

  it('drops an account name and layout outside the home', () => {
    expect(logPath('/Volumes/Backup/ana/index.sqlite', home, 'index')).toBe('<outside-home> index')
  })

  it('does not mistake a sibling directory for the home', () => {
    expect(logPath('/Users/anastasia/.claude', home, 'config')).toBe('<outside-home> config')
  })

  it('treats a trailing slash on the root as the same root', () => {
    expect(logPath('/Users/ana/.claude', createHomeRoot('/Users/ana/'), 'config')).toBe('~/.claude')
  })
})
