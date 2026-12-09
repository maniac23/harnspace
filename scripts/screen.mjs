#!/usr/bin/env node
// Screenshots of every shipped route, from the packaged app.
//
// The agent can drive the app through Playwright but cannot look at a window;
// without this, a spacing or contrast mistake is only found by a reviewer
// reading class attributes. `pnpm screens` builds and runs it. The full set
// lands in test-results/screens/ (ignored by git); the README's own images are
// composed into a macOS window frame and written to docs/screenshots/ so they
// ship with the repository.
//
// The app reads a throwaway fixture home, never the developer's own agent
// directories (`docs/product/plan.md`, R3). Setup is completed and a scan
// settled before the first capture: a screenshot of the first-run screen or of
// empty counts is not a screenshot of the app.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { _electron as electron } from '@playwright/test'

const appBundle = join('dist', `mac${process.arch === 'arm64' ? '-arm64' : ''}`, 'Harnspace.app')
const executablePath = join(appBundle, 'Contents', 'MacOS', 'Harnspace')
const outputDir = join('test-results', 'screens')
const readmeDir = join('docs', 'screenshots')
// The images the README uses; every route is still captured for review.
const readmeRoutes = new Set(['dashboard', 'skills', 'backups', 'about'])
const agentIds = { claudeCode: 'claude-code', cursor: 'cursor' }
const nativeSkillSource = 'skills-native'
const deploySkill = 'deploy'
const backupSkill = 'staging'
const uiTimeout = 30_000
const screenshotPath = (directory, name, theme) =>
  join(directory, theme === 'light' ? `${name}.png` : `${name}-${theme}.png`)
const setupSelector = '[data-testid="setup"]'
const dashboardSelector = '[data-testid="dashboard"]'
const routes = [
  ['dashboard', '/dashboard', '[data-testid="dashboard-count-skill"]'],
  ['skills', '/skills', '[data-testid="skill-row"]'],
  ['plugins', '/plugins', '[data-testid="plugin-row"]'],
  ['mcp', '/mcp', '[data-testid="mcp-table"]'],
  ['mcp-detail', '/mcp/github', '[data-testid="mcp-entry"]'],
  ['agents', '/agents', '[data-testid="agent-row"]'],
  ['backups', '/settings/backups', '[data-testid="backup-row"]'],
  ['about', '/settings/about', '[data-testid="about-version"]'],
]

if (!existsSync(executablePath)) {
  console.error(`No packaged app at ${executablePath}. Run \`pnpm build:dir\` first.`)
  process.exit(1)
}

const packageVersion = JSON.parse(readFileSync('package.json', 'utf8')).version
const tokens = JSON.parse(readFileSync(join('src', 'tokens', 'tokens.json'), 'utf8'))

// The README images sit in a macOS window: Tahoe's rounded corner, the three
// traffic lights over the sidebar's reserved row, and a soft drop shadow. The
// page capture cannot include native chrome, so it is composited here rather
// than left as a browser-like rectangle. The light/dark pair stays raw in
// test-results/screens; the README uses the dark one, matching the cover.
const framePadding = 44
const frameRadius = 14
const pngSize = (file) => {
  const header = readFileSync(file)
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) }
}

const composeWindowFrame = async (runningApp, source, target) => {
  const { width, height } = pngSize(source)
  const image = readFileSync(source).toString('base64')
  const lights = [tokens.color.chrome.close, tokens.color.chrome.minimize, tokens.color.chrome.zoom]
    .map((colour) => `<span class="light" style="background:${colour}"></span>`)
    .join('')
  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      html,
      body {
        margin: 0;
        width: 100%;
        height: 100%;
        background: transparent;
        overflow: hidden;
      }
      .window {
        position: absolute;
        left: ${framePadding}px;
        top: ${framePadding}px;
        width: ${width}px;
        height: ${height}px;
        border-radius: ${frameRadius}px;
        overflow: hidden;
        background: ${tokens.color.dark.canvas};
        box-shadow:
          0 18px 44px rgba(0, 0, 0, 0.45),
          0 2px 8px rgba(0, 0, 0, 0.3);
      }
      .window::after {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: ${frameRadius}px;
        box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.13);
        pointer-events: none;
      }
      img {
        display: block;
        width: 100%;
        height: 100%;
      }
      .lights {
        position: absolute;
        left: 16px;
        top: 18px;
        display: flex;
        gap: 8px;
      }
      .light {
        width: 12px;
        height: 12px;
        border-radius: 50%;
        box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.25);
      }
    </style>
  </head>
  <body>
    <div class="window">
      <img src="data:image/png;base64,${image}" alt="" />
      <div class="lights">${lights}</div>
    </div>
  </body>
</html>`

  const png = await runningApp.evaluate(
    async ({ BrowserWindow }, { html, width, height }) => {
      const window = new BrowserWindow({
        width,
        height,
        useContentSize: true,
        show: false,
        frame: false,
        transparent: true,
        webPreferences: { backgroundThrottling: false },
      })
      await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
      await window.webContents.executeJavaScript('document.images[0].decode()')
      await new Promise((resolve) => setTimeout(resolve, 250))
      const image = await window.webContents.capturePage()
      window.destroy()
      return image.toPNG().toString('base64')
    },
    { html, width: width + framePadding * 2, height: height + framePadding * 2 },
  )

  writeFileSync(target, Buffer.from(png, 'base64'))
}

const dataDir = mkdtempSync(join(tmpdir(), 'harnspace-screens-'))
const homeRoot = mkdtempSync(join(tmpdir(), 'harnspace-screens-home-'))
const backupsRoot = join(dataDir, 'backups')
// Real writes stamp the backup with the capture time. Pin the fixture's two
// backups to fixed times so a re-shoot only differs where the app changed.
const fixedBackupTimes = { install: '2026-11-23T09:41:00.000Z', remove: '2026-11-23T09:42:00.000Z' }

const skill = (name, contents) => {
  const directory = join(homeRoot, '.claude', 'skills', name)
  mkdirSync(directory, { recursive: true })
  writeFileSync(join(directory, 'SKILL.md'), contents)
  return directory
}

const cursorSkill = (name, contents) => {
  const directory = join(homeRoot, '.cursor', 'skills', name)
  mkdirSync(directory, { recursive: true })
  writeFileSync(join(directory, 'SKILL.md'), contents)
  return directory
}

skill(deploySkill, '---\nname: deploy\ndescription: Ship a release.\n---\n\n# deploy\n')
skill('review', '---\nname: review\ndescription: Review a diff.\n---\n\n# review\n')
// The source for the two fixture backups. It is removed before a capture, so
// the inventory in the screenshots is the same three-skill set as before.
cursorSkill(backupSkill, '---\nname: staging\ndescription: A staging copy.\n---\n\n# staging\n')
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
mkdirSync(readmeDir, { recursive: true })

const app = await electron.launch({
  executablePath,
  env: { ...process.env, HARNSPACE_DATA_DIR: dataDir, HARNSPACE_HOME: homeRoot },
})

const waitForSetupOrDashboard = async (page) => {
  await page.waitForSelector(`${setupSelector}, ${dashboardSelector}`, { timeout: uiTimeout })
}

const completeSetupBySkip = async (page) => {
  await waitForSetupOrDashboard(page)
  // Setup is a multi-step wizard; Skip lands on the same finished state in one
  // click, which is what the screenshots show. Keep clicking while a step is
  // still on screen because the transition is asynchronous. The cap turns a
  // stuck wizard into a failure instead of an unattended run that never ends.
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if ((await page.locator(setupSelector).count()) === 0) return
    await page.getByTestId('setup-skip').click()
    await page.waitForSelector(`${dashboardSelector}, ${setupSelector}`)
  }
  throw new Error('Setup did not finish after 10 Skip clicks')
}

/** The Dashboard's counts come from main, so numeric means the scan imported. */
const waitForDashboard = async (page) => {
  await page.waitForFunction(
    () => {
      const skill = document.querySelector('[data-testid="dashboard-count-skill"]')
      const mcp = document.querySelector('[data-testid="dashboard-count-mcp"]')
      return /^\d+$/.test((skill?.textContent ?? '').trim()) && /^\d+$/.test((mcp?.textContent ?? '').trim())
    },
    undefined,
    { timeout: uiTimeout },
  )
}

const readAppState = async (page) => {
  const reply = await page.evaluate(() => globalThis.harnspace.app.state())
  if (!reply.ok) throw new Error(`app:state refused: ${reply.error.code}`)
  return reply.data
}

/**
 * A write can still be settling when the fixture edits the home directly, and
 * `scan:start` refuses rather than queueing. Retry only that refusal; the
 * generation it returns is what proves the pass we asked for finished.
 */
const startScan = async (page) => {
  const before = await readAppState(page)
  const generation = before.scan?.generation ?? -1
  const deadline = Date.now() + uiTimeout
  for (;;) {
    const reply = await page.evaluate(() => globalThis.harnspace.scan.start())
    if (reply.ok) return generation
    if (reply.error.code !== 'conflict' || Date.now() >= deadline) {
      throw new Error(`scan:start refused: ${reply.error.code}`)
    }
    await page.waitForTimeout(100)
  }
}

const waitForInstallation = async (page, ref, shouldExist) => {
  await page.waitForFunction(
    async ({ ref, shouldExist }) => {
      const reply = await globalThis.harnspace.app.state()
      if (!reply.ok || reply.data.scan === null) return false
      const found = reply.data.scan.installations.some(
        (installation) =>
          installation.agentId === ref.agentId &&
          installation.sourceId === ref.sourceId &&
          installation.name === ref.resourceName,
      )
      return shouldExist ? found : !found
    },
    { ref, shouldExist },
    { timeout: uiTimeout },
  )
}

const previewAndExecute = async (page, request) => {
  const error = await page.evaluate(async (request) => {
    const api = globalThis.harnspace
    const preview =
      request.kind === 'install'
        ? await api.writes.previewInstall(request.input)
        : await api.writes.previewRemove(request.input)
    if (!preview.ok) return `preview refused: ${preview.error.code}`
    if (preview.data.kind !== 'planned') return 'preview was cancelled'
    const executed = await api.writes.execute({ planId: preview.data.planId })
    if (!executed.ok) return `execute refused: ${executed.error.code}`
    if (executed.data.status !== 'committed') return `write ended ${executed.data.status}`
    return undefined
  }, request)
  if (error !== undefined) throw new Error(error)
}

/**
 * The Backups screen needs real rows, and a backup exists only after a real
 * write. Copy the fixture's staging skill from Cursor into Claude Code, then
 * remove it: the install leaves an `after` backup and the remove leaves a
 * `before` one, both restore-verifiable and both on a selected agent.
 */
const writeFixtureBackups = async (page) => {
  const source = { agentId: agentIds.cursor, sourceId: nativeSkillSource, resourceName: backupSkill }
  const target = { agentId: agentIds.claudeCode, sourceId: nativeSkillSource, resourceName: backupSkill }

  await previewAndExecute(page, { kind: 'install', input: { agentId: agentIds.claudeCode, from: source } })
  await waitForInstallation(page, target, true)

  await previewAndExecute(page, { kind: 'remove', input: target })
  await waitForInstallation(page, target, false)
}

/**
 * The manifests are real, only their clock is fixture: rewrite the capture
 * time after the writes, before the next state push reads the backups, so the
 * Backups image does not carry a new timestamp on every re-shoot.
 */
const pinBackupTimes = () => {
  for (const entry of readdirSync(backupsRoot)) {
    const manifestPath = join(backupsRoot, entry, 'manifest.json')
    if (!existsSync(manifestPath)) continue
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const createdAt = fixedBackupTimes[manifest.operation]
    if (createdAt === undefined) continue
    manifest.createdAt = createdAt
    writeFileSync(manifestPath, JSON.stringify(manifest))
  }
}

const closeApp = async (runningApp) => {
  const child = runningApp.process()
  await runningApp.evaluate(({ app: electronApp }) => electronApp.quit()).catch(() => undefined)
  await runningApp.close().catch(() => undefined)
  // `close()` can resolve before the single-instance lock is released, and the
  // next `pnpm screens` would then launch into the old process. Wait for the
  // child to actually exit, and only force it after the graceful timeout.
  const until = Date.now() + 5_000
  while (child.exitCode === null && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  if (child.exitCode === null) child.kill('SIGKILL')
}

const themes = ['light', 'dark']

try {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  // Wide enough that the content column clears 1024px, so a screen that still
  // centres itself shows the gap in the capture instead of hiding it.
  await page.setViewportSize({ width: 1600, height: 1000 })

  await completeSetupBySkip(page)
  await waitForDashboard(page)

  const initial = await readAppState(page)
  if (initial.appVersion !== packageVersion) {
    throw new Error(
      `the packaged app is ${initial.appVersion}, but package.json says ${packageVersion}; run \`pnpm build:dir\` first`,
    )
  }
  console.log(`Harnspace ${initial.appVersion} (${appBundle})`)

  await writeFixtureBackups(page)
  pinBackupTimes()

  // The source copy leaves the inventory too: the captures show the same three
  // skills as the previous set, while the backups say which agent held it.
  rmSync(join(homeRoot, '.cursor', 'skills', backupSkill), { recursive: true, force: true })
  const previousGeneration = await startScan(page)
  await page.waitForFunction(
    async ({ name, previousGeneration }) => {
      const reply = await globalThis.harnspace.app.state()
      if (!reply.ok || reply.data.scan === null) return false
      if (reply.data.scan.generation <= previousGeneration) return false
      return !reply.data.scan.installations.some((installation) => installation.name === name)
    },
    { name: backupSkill, previousGeneration },
    { timeout: uiTimeout },
  )

  // The About row is the only place the version is rendered; fail loudly rather
  // than ship a README image whose build cannot state which version it is.
  await page.goto('app://harnspace/settings/about')
  await page.waitForSelector('[data-testid="about-version"]')
  const shownVersion = (await page.getByTestId('about-version').textContent())?.trim()
  if (shownVersion !== packageVersion) {
    throw new Error(`About shows ${JSON.stringify(shownVersion)}, expected ${packageVersion}`)
  }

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
      await page.waitForSelector(ready)
      // Light keeps the plain name; dark adds a suffix, so a single pass still
      // reads as the reference screenshots.
      const file = screenshotPath(outputDir, name, theme)
      await page.screenshot({ path: file, fullPage: true })
      console.log(`${route} (${theme}) -> ${file}`)
    }
  }

  // The README gets its own pass at the app's default window size, after the
  // wide review captures: at GitHub's column width 1200 x 800 keeps the type
  // and the traffic lights legible. The frame is drawn from the dark page
  // capture, so the README shows the window rather than the bare document.
  await page.evaluate(async () => {
    await globalThis.harnspace.settings.set({ theme: 'dark' })
  })
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  await page.setViewportSize({ width: 1200, height: 800 })
  for (const [name, route, ready] of routes) {
    if (!readmeRoutes.has(name)) continue
    await page.goto(`app://harnspace${route}`)
    await page.waitForSelector(ready)
    const file = join(outputDir, `readme-${name}.png`)
    await page.screenshot({ path: file })
    await composeWindowFrame(app, file, join(readmeDir, `${name}.png`))
    console.log(`README ${name} -> ${join(readmeDir, `${name}.png`)}`)
  }
} finally {
  await closeApp(app)
  rmSync(dataDir, { recursive: true, force: true })
  rmSync(homeRoot, { recursive: true, force: true })
}
