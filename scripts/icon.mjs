#!/usr/bin/env node
// Builds every app-icon raster and build/icon.icns from build/icon.svg.
// Usage: pnpm icon
//
// The SVG is the master; the PNGs and the .icns are output and must not be
// edited by hand. There is no SVG rasteriser in Node and none in the dependency
// list, so the system `sips` draws the SVG at each size. Quick Look is not
// usable here: it flattens a thumbnail onto opaque white, filling the
// transparent margin the artwork needs. `sips` keeps the alpha channel, and
// `iconutil` assembles the iconset. Both ship with macOS, which this step
// already required, and neither touches the network.
//
// The artwork pre-rounds its own squircle: macOS does not mask app icons, and
// Tahoe boxes a full-bleed square in grey (issue #130).

import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const svg = join(root, 'build', 'icon.svg')
const iconset = join(root, 'build', 'icon.iconset')
const icns = join(root, 'build', 'icon.icns')

// Apple's iconset naming: each pixel size can appear at 1x and at 2x.
const iconsetEntries = [
  ['icon_16x16.png', 16],
  ['icon_16x16@2x.png', 32],
  ['icon_32x32.png', 32],
  ['icon_32x32@2x.png', 64],
  ['icon_128x128.png', 128],
  ['icon_128x128@2x.png', 256],
  ['icon_256x256.png', 256],
  ['icon_256x256@2x.png', 512],
  ['icon_512x512.png', 512],
  ['icon_512x512@2x.png', 1024],
]

/** IHDR width, big-endian, 16 bytes into a PNG. */
const pngWidth = (file) => readFileSync(file).readUInt32BE(16)

if (process.platform !== 'darwin') {
  console.error('icon: only macOS has sips and iconutil; run this on a Mac.')
  process.exit(1)
}

const renderDir = mkdtempSync(join(tmpdir(), 'harnspace-icon-'))

const render = (size) => {
  const png = join(renderDir, `icon-${size}.png`)
  execFileSync('sips', ['-s', 'format', 'png', '-z', String(size), String(size), svg, '--out', png], {
    stdio: 'pipe',
  })
  if (!existsSync(png)) throw new Error(`sips produced no PNG for ${size}px`)
  const width = pngWidth(png)
  if (width !== size) throw new Error(`sips rendered ${width}px, expected ${size}px`)
  return png
}

try {
  rmSync(iconset, { recursive: true, force: true })
  mkdirSync(iconset, { recursive: true })

  for (const size of [...new Set(iconsetEntries.map(([, entrySize]) => entrySize))]) {
    const png = render(size)
    for (const [name, entrySize] of iconsetEntries) {
      if (entrySize === size) copyFileSync(png, join(iconset, name))
    }
  }

  rmSync(icns, { force: true })
  execFileSync('iconutil', ['-c', 'icns', iconset, '-o', icns], { stdio: 'pipe' })
  console.log(`icon: ${iconsetEntries.length} PNGs in build/icon.iconset and build/icon.icns from build/icon.svg`)
} finally {
  rmSync(renderDir, { recursive: true, force: true })
}
