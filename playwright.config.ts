import { defineConfig } from '@playwright/test'

// One end-to-end seam: the packaged build. `test:e2e` expects `pnpm build:dir`
// to have run — the launch target is the packaged binary, because only a
// packaged app takes the `app://` branch (see test/e2e/boot.spec.ts).
export default defineConfig({
  testDir: 'test/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
})
