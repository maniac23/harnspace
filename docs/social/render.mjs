#!/usr/bin/env node
// Renders docs/social/banner.png, the GitHub social preview, from banner.html.
// Usage: node docs/social/render.mjs (from the repo root, on macOS)
//
// The banner is drawn in HTML rather than generated: the app icon comes from
// build/icon.svg, the four glyphs are the lucide icons the app itself uses
// (file-text, box, network, bot), and the palette is tokens.json's dark theme.
// Chromium renders at 2x, then `sips` downsamples so the type and hairlines
// land on whole pixels at 1280 x 640.
//
// A 24-bit screenshot is ~500 KB at this size. GitHub renders the preview at
// roughly 600 px wide, so the 24-bit image is reduced to a 256-colour palette
// with ffmpeg's error-diffusion dither; that is ~200 KB and keeps the gradient
// smooth. Without ffmpeg the 24-bit PNG is still correct, just heavier.

import { execFileSync } from 'node:child_process'
import { renameSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const pageUrl = new URL('./banner.html', import.meta.url).href
const retinaPath = fileURLToPath(new URL('./banner@2x.png', import.meta.url))
const outputPath = fileURLToPath(new URL('./banner.png', import.meta.url))
const palettePath = fileURLToPath(new URL('./banner-palette.png', import.meta.url))

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({
  viewport: { width: 1280, height: 640 },
  deviceScaleFactor: 2,
})

await page.goto(pageUrl)
await page.evaluate(() => document.fonts.ready)
await page.waitForTimeout(300)
await page.screenshot({ path: retinaPath })
await browser.close()

execFileSync('sips', ['-z', '640', '1280', retinaPath, '--out', outputPath], { stdio: 'pipe' })
rmSync(retinaPath)

try {
  execFileSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      outputPath,
      '-vf',
      'split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=sierra2_4a',
      '-frames:v',
      '1',
      '-compression_level',
      '100',
      palettePath,
    ],
    { stdio: 'pipe' },
  )
  renameSync(palettePath, outputPath)
} catch {
  rmSync(palettePath, { force: true })
  console.warn('ffmpeg not found; keeping the heavier 24-bit PNG')
}

console.log(`wrote ${outputPath}`)
