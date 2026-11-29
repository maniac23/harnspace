import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * A reveal action opens a path in Finder, so it carries `FolderOpen` at the
 * size its button sets ([icons.md](../../docs/design/icons.md)). The rule is a
 * shape rather than a judgement call, and a view added later is exactly the
 * place it gets forgotten, so it is checked against the source: mounting every
 * view to look for one glyph costs more than reading them.
 */
const ROOT = 'src/renderer/src'

const vueFiles = (directory: string): string[] =>
  readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry)
    if (statSync(path).isDirectory()) return vueFiles(path)
    return path.endsWith('.vue') ? [path] : []
  })

const BUTTON = /<(Button|button)\b([^>]*)>([\s\S]*?)<\/\1>/g
const TAGS = /<[^>]*>/g

const reveals = vueFiles(ROOT).flatMap((file) => {
  const source = readFileSync(file, 'utf8')
  return [...source.matchAll(BUTTON)]
    .map((match) => ({
      file,
      attributes: match[2] as string,
      text: (match[3] as string).replace(TAGS, '').trim(),
      markup: match[0],
    }))
    .filter((button) => `${button.attributes} ${button.text}`.includes('Reveal'))
})

describe('every reveal button carries the folder glyph', () => {
  it('finds the reveal buttons in the views', () => {
    expect(reveals.length).toBeGreaterThan(15)
  })

  it.each(reveals.map((reveal) => [reveal.file, reveal] as const))('%s', (_file, reveal) => {
    expect(reveal.markup).toContain('FolderOpen')
  })

  it('names an icon-only reveal and gives it a tooltip', () => {
    const iconOnly = reveals.filter((reveal) => reveal.text === '')

    expect(iconOnly.length).toBeGreaterThan(0)
    for (const reveal of iconOnly) {
      expect(reveal.attributes, reveal.file).toContain('aria-label=')
      expect(reveal.attributes, reveal.file).toContain('title=')
    }
  })

  it('leaves no external-link glyph behind', () => {
    const offenders = vueFiles(ROOT).filter((file) => readFileSync(file, 'utf8').includes('ExternalLink'))

    expect(offenders).toEqual([])
  })
})
