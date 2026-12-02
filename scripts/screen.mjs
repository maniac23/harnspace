#!/usr/bin/env node
// Screenshots of every shipped route, from the packaged app.
//
// The agent can drive the app through Playwright but cannot look at a window;
// without this, a spacing or contrast mistake is only found by a reviewer
// reading class attributes. `pnpm screens` builds and runs it, and the PNGs
// land in test-results/screens/ — ignored by git, because the visual language
// keeps screenshots out of the repository.
//
// The app reads a throwaway fixture home, never the developer's own agent
// directories (`docs/product/plan.md`, R3).

import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { _electron as electron } from '@playwright/test'

const appBundle = join('dist', `mac${process.arch === 'arm64' ? '-arm64' : ''}`, 'Harnspace.app')
const executablePath = join(appBundle, 'Contents', 'MacOS', 'Harnspace')
const outputDir = join('test-results', 'screens')
const routes = [
  ['dashboard', '/dashboard'],
  ['skills', '/skills'],
  ['plugins', '/plugins'],
  ['mcp', '/mcp', '[data-testid="mcp-table"]'],
  ['mcp-detail', '/mcp/github', '[data-testid="mcp-entry"]'],
  ['agents', '/agents'],
]

if (!existsSync(executablePath)) {
  console.error(`No packaged app at ${executablePath}. Run \`pnpm build:dir\` first.`)
  process.exit(1)
}

const dataDir = mkdtempSync(join(tmpdir(), 'harnspace-screens-'))
const homeRoot = mkdtempSync(join(tmpdir(), 'harnspace-screens-home-'))

const skill = (name, contents) => {
  const directory = join(homeRoot, '.claude', 'skills', name)
  mkdirSync(directory, { recursive: true })
  writeFileSync(join(directory, 'SKILL.md'), contents)
  return directory
}

skill('deploy', '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n')
skill('review', '---\nname: review\ndescription: Review a diff.\n---\n\n# review\n')
// One Broken Installation, so the Dashboard has an attention row and the
// Agents screen has a count that is not zero.
skill('changelog', 'No frontmatter here, so the scan reports this skill as Broken.\n')

// A plugin bundle, so the Plugins screen has a group with full detail.
const plugin = join(homeRoot, '.claude', 'plugins', 'build-tools', '.claude-plugin')
mkdirSync(plugin, { recursive: true })
writeFileSync(
  join(plugin, 'plugin.json'),
  JSON.stringify({ name: 'build-tools', version: '1.2.0', description: 'Lint and bundle a release.' }),
)

// One MCP name two agents configure, so the table has a row with two
// transports and the drill-down has two panels with different field labels.
mkdirSync(join(homeRoot, '.cursor'), { recursive: true })
writeFileSync(
  join(homeRoot, '.claude.json'),
  JSON.stringify({
    mcpServers: {
      GitHub: {
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-github'],
        env: { GITHUB_TOKEN: 'ghp_example' },
      },
    },
  }),
)
writeFileSync(
  join(homeRoot, '.cursor', 'mcp.json'),
  JSON.stringify({ mcpServers: { github: { url: 'https://api.githubcopilot.com/mcp/' } } }),
)

mkdirSync(outputDir, { recursive: true })

const app = await electron.launch({
  executablePath,
  env: { ...process.env, HARNSPACE_DATA_DIR: dataDir, HARNSPACE_HOME: homeRoot },
})

const themes = ['light', 'dark']

try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  // Wide enough that the content column clears 1024px, so a screen that still
  // centres itself shows the gap in the capture instead of hiding it.
  await page.setViewportSize({ width: 1600, height: 1000 })

  for (const theme of themes) {
    // The saved setting drives native appearance, so the theme goes through
    // the bridge: emulation would only move `prefers-color-scheme` and leave
    // the vibrancy and traffic lights on the previous scheme.
    await page.evaluate(async (value) => {
      await globalThis.harnspace.settings.set({ theme: value })
    }, theme)
    await page.waitForFunction((value) => document.documentElement.dataset.theme === value, theme)

    for (const [name, route, ready] of routes) {
      await page.goto(`app://harnspace${route}`)
      await page.waitForSelector(ready ?? 'main')
      // Light keeps the plain name; dark adds a suffix, so a single pass still
      // reads as the reference screenshots.
      const file = join(outputDir, theme === 'light' ? `${name}.png` : `${name}-${theme}.png`)
      await page.screenshot({ path: file, fullPage: true })
      console.log(`${route} (${theme}) -> ${file}`)
    }
  }
} finally {
  await app.close()
  rmSync(dataDir, { recursive: true, force: true })
  rmSync(homeRoot, { recursive: true, force: true })
}
