import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

/**
 * The packaged path for a flat skill: OpenCode accepts one `<id>.md` at its
 * skills root, and the app must discover it as a one-file Installation and open
 * its detail. The write path's remove and restore against that file are covered
 * by the integration suite; this proves the packaged scan produces the row.
 */

const appBundle = join('dist', `mac${process.arch === 'arm64' ? '-arm64' : ''}`, 'Agent Hub.app')
const executablePath = join(appBundle, 'Contents', 'MacOS', 'Agent Hub')

let app: ElectronApplication
let page: Page
const dataDir = mkdtempSync(join(tmpdir(), 'agent-hub-e2e-flat-'))
const homeRoot = mkdtempSync(join(tmpdir(), 'agent-hub-e2e-flat-home-'))

test.beforeAll(async () => {
  if (!existsSync(executablePath)) {
    throw new Error(`No packaged app at ${executablePath}. Run \`pnpm test:e2e\`, which builds first.`)
  }

  const skills = join(homeRoot, '.config', 'opencode', 'skills')
  mkdirSync(skills, { recursive: true })
  writeFileSync(
    join(skills, 'changelog.md'),
    '---\nname: changelog\ndescription: Keep a changelog.\n---\n\n# changelog\n',
  )

  app = await electron.launch({
    executablePath,
    env: { ...(process.env as Record<string, string>), AGENT_HUB_DATA_DIR: dataDir, AGENT_HUB_HOME: homeRoot },
  })
  page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.getByTestId('setup-skip').click()
  await expect(page.getByTestId('dashboard')).toBeVisible()
})

test.afterAll(async () => {
  await app?.close()
  rmSync(dataDir, { recursive: true, force: true })
  rmSync(homeRoot, { recursive: true, force: true })
})

test('discovers a flat OpenCode skill and opens its one-file detail', async () => {
  await app.evaluate(async ({ BrowserWindow }, url) => {
    await BrowserWindow.getAllWindows()[0]?.loadURL(url)
  }, 'app://agent-hub/skills')
  await expect(page.getByTestId('skills')).toBeVisible()

  const row = page.getByTestId('skill-row').filter({ hasText: 'changelog' })
  await expect(row).toBeVisible()
  await row.click()

  await expect(page.getByTestId('skill-detail-name')).toHaveText('changelog')
  await expect(page.getByTestId('skill-installation-count')).toHaveText('1 installation')
  await expect(page.getByTestId('installation-path')).toContainText('changelog.md')
})
