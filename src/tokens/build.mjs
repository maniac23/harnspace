// tokens.json -> tokens.css, twice: once for the renderer bundle, once into
// public/ so the script-free error page can link it over the same scheme.
//
// One source of values: src/tokens/tokens.json. Never edit an output.
//
// Runtime names carry a `ds-` prefix because Tailwind v4 owns several of the
// obvious names (`--color-*`, `--radius-*`, `--shadow-*`, `--ease-*`, `--font-*`).
// `src/renderer/src/styles/theme.css` maps those namespaces onto these variables
// inside `@theme inline`, which is the one place the two vocabularies meet.
//
// Themes are one block per theme and nothing else: the renderer sets
// `data-theme` on <html> before first paint and there is no prefers-color-scheme
// block, because a second copy of the dark values is a second source of truth.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const tokens = JSON.parse(await readFile(join(here, 'tokens.json'), 'utf8'))

const px = (value) => `${value}px`
const name = (token) => `--ds-${token}`
const lines = []

const push = (line = '') => lines.push(line)

push('/* Generated from src/tokens/tokens.json by src/tokens/build.mjs — do not edit. */')
push()
push(':root {')

push('  /* type families */')
for (const [key, value] of Object.entries(tokens.type.family)) {
  push(`  ${name(`font-${key}`)}: ${value};`)
}

push()
push('  /* type scale: shorthand + size, for text steps that need one number */')
for (const [key, step] of Object.entries(tokens.type.scale)) {
  const family = key === 'mono' ? 'var(--ds-font-mono)' : 'var(--ds-font-ui)'
  push(`  ${name(`type-${key}`)}: ${step.weight} ${px(step.size)}/${px(step.lineHeight)} ${family};`)
  push(`  ${name(`type-${key}-size`)}: ${px(step.size)};`)
  push(`  ${name(`type-${key}-line-height`)}: ${px(step.lineHeight)};`)
  push(`  ${name(`type-${key}-weight`)}: ${step.weight};`)
}
push(`  ${name('tracking-overline')}: ${tokens.type.tracking.overline}em;`)

push()
push('  /* space: 4pt grid with a 2px half step */')
for (const [key, value] of Object.entries(tokens.space)) {
  push(`  ${name(`space-${key}`)}: ${px(value)};`)
}

push()
push('  /* sizes: controls, rows, fixed columns */')
for (const [key, value] of Object.entries(tokens.size)) {
  push(`  ${name(key)}: ${px(value)};`)
}

push()
push('  /* radii */')
for (const [key, value] of Object.entries(tokens.radius)) {
  push(`  ${name(`radius-${key}`)}: ${px(value)};`)
}

push()
push('  /* elevation: three levels, no glow */')
for (const [key, value] of Object.entries(tokens.elevation)) {
  push(`  ${name(`shadow-${key}`)}: ${value};`)
}

// Durations are every numeric motion key; easings and the reduced-motion value
// are the rest. Deriving the list means a new duration cannot be emitted in one
// place and forgotten in the other.
const motionDurations = Object.keys(tokens.motion).filter((key) => key !== 'reduced' && !key.startsWith('ease-'))
const motionEasings = Object.keys(tokens.motion).filter((key) => key.startsWith('ease-'))

push()
push('  /* motion */')
for (const key of motionDurations) {
  push(`  ${name(`motion-${key}`)}: ${tokens.motion[key]}ms;`)
}
for (const key of motionEasings) {
  push(`  ${name(key)}: ${tokens.motion[key]};`)
}

push()
push('  /* glass: overlay material */')
push(`  ${name('glass-blur')}: ${px(tokens.glass.blur)};`)
push(`  ${name('glass-saturate')}: ${tokens.glass.saturate}%;`)
push(`  ${name('glass-scroll-edge')}: ${px(tokens.glass['scroll-edge'])};`)

push()
push('  /* window chrome: system colours, not brand colours */')
for (const [key, value] of Object.entries(tokens.color.chrome)) {
  push(`  ${name(`chrome-${key}`)}: ${value};`)
}

push('}')
push()

for (const theme of ['light', 'dark']) {
  push(`[data-theme="${theme}"] {`)
  push(`  color-scheme: ${theme};`)
  for (const [key, value] of Object.entries(tokens.color[theme])) {
    push(`  ${name(key)}: ${value};`)
  }
  push('}')
  push()
}

push('@media (prefers-reduced-motion: reduce) {')
push('  :root {')
for (const key of motionDurations) {
  push(`    ${name(`motion-${key}`)}: ${tokens.motion.reduced}ms;`)
}
push('  }')
push('}')
push()

const css = lines.join('\n')
const targets = [
  join(root, 'src', 'renderer', 'src', 'styles', 'tokens.css'),
  join(root, 'src', 'renderer', 'public', 'tokens.css'),
]

for (const target of targets) {
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, css, 'utf8')
}

console.log(`tokens.css written to ${targets.length} targets (${lines.length} lines)`)
