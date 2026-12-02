# Stack verification

The version matrix and the twelve traps, moved here from [#10](https://github.com/maniac23/harnspace/issues/10) so it is in the repository rather than in an issue comment. Normative for what the build pins; [`renderer-host.md`](../architecture/renderer-host.md) and [`data.md`](../architecture/data.md) point at it instead of at the issue.

The S1 verdict from #16 — which traps bit, and which are still open — is on that issue. Exact versions installed are `package.json`'s; this table records the line that was verified against them, not a second pin.

## November 2026

Verified against npm registry dist-tags, the Electron release feed, and vendor docs on 2026-11-10. Everything below is the current stable line, not a memory of it.

## Version matrix

| Package                             | Version                     | Notes                                                                                                                                              |
| ----------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `electron`                          | **45.2.3** (2026-11-04)     | Chromium 156.0.8078.80, Node 24.22.2, V8 15.6, ABI (`modules`) 150. macOS **Ventura (13) and up** — Tahoe is inside the support window.            |
| `electron-vite`                     | **6.0.0** (2026-10-14)      | Maintained, actively released. Peer `vite ^6 \|\| ^7 \|\| ^8`, Node `^20.19 \|\| >=22.12`. Its Electron→target map stops at **44**, not 45.        |
| `vite`                              | 8.3.7                       | electron-vite 6 bundles `rolldown ~1.2.10`.                                                                                                        |
| `@vitejs/plugin-vue`                | 6.0.10                      | Peer accepts Vite 8.                                                                                                                               |
| `vue`                               | 3.5.45                      | —                                                                                                                                                  |
| `vue-router`                        | **5.5.0** (published today) | v5 has been stable since 5.0.0 (Jan 2026). Peer: `vue ^3.5.34`, `vite ^7.3 \|\| ^8`.                                                               |
| `tailwindcss` / `@tailwindcss/vite` | 4.3.5 / 4.3.5               | CSS-first. No `tailwind.config.js`.                                                                                                                |
| `shadcn-vue`                        | **2.9.0** (2026-10-28)      | Tailwind v4 is the documented default path.                                                                                                        |
| `reka-ui`                           | 2.11.0                      | shadcn-vue primitive layer.                                                                                                                        |
| `better-sqlite3`                    | **13.0.3** (2026-08-05)     | N-API (Node-API 10), prebuilds shipped **inside the npm tarball** (`prebuilds/darwin-{arm64,x64}.node`), no `prebuild-install`, no install script. |
| `drizzle-orm`                       | **0.45.4**                  | `latest`. v1.0 is at `1.0.0-rc.5`; the docs site already documents v1.                                                                             |
| `drizzle-kit`                       | 0.31.11                     | CLI for `generate` / `migrate` / `push`.                                                                                                           |
| `vitest`                            | **5.1.0**                   | Node `^22.12 \|\| ^24 \|\| >=26`; `workspace` is gone, use `test.projects`.                                                                        |
| `@playwright/test`                  | **1.65.0**                  | `_electron` still documented as **experimental**, Electron v21+.                                                                                   |
| `electron-builder`                  | **26.18.0**                 | v27 is `27.0.0-alpha.14`; v27 docs are live but not shipped.                                                                                       |
| `@electron/rebuild`                 | 4.2.1                       | Optional now (see trap 2).                                                                                                                         |
| `pnpm`                              | 12.18.0                     | Structural settings moved to `pnpm-workspace.yaml`.                                                                                                |
| `typescript` / `vue-tsc`            | 5.9.3 / 3.3.14              | TS 7 does not work here at all — see trap 13. This row carries the version the repo uses, not the newest published one.                            |

## Traps

1. **Drizzle migration SQL never reaches the packaged app — blocker.** `drizzle-kit generate` writes `drizzle/**/migration.sql`; Vite bundles JS only, so those files are absent from `app.asar`. Runtime migration is `migrate(db, { migrationsFolder })` from `drizzle-orm/better-sqlite3/migrator` (export confirmed in 0.45.4). Ship the folder via `extraResources` and resolve it from `process.resourcesPath` in production, `__dirname` in dev.

2. **`@electron/rebuild` is no longer required for better-sqlite3 — costly if you don't know it.** v13.0.0 moved to N-API specifically so one prebuild works across Node and Electron ABIs, and dropped `prebuild-install`. A rebuild step is now pure build-time cost (needs Xcode CLT, adds minutes) and can actively fail CI. Keep `@electron/rebuild` only for other non-N-API native modules. electron-builder still auto-rebuilds native deps during `build` and `install-app-deps` unless you set `npmRebuild: false`.

3. **`.node` inside asar crashes at runtime — costly.** electron-builder's troubleshooting doc names better-sqlite3 explicitly: unpack `node_modules/better-sqlite3/**` (or `**/*.node`). Symptom is `Error: Module did not self-register`. Signing/notarization is unaffected as long as the unpacked `.node` sits in `Contents/Resources/app.asar.unpacked/` and is covered by the normal deep signature; don't add `--options=runtime`-style exceptions for it.

4. **`createWebHistory()` under `file://` breaks — blocker for a normal-looking app.** `file` is not a _standard_ scheme (Electron's own protocol docs say so), so history routing and relative resolution misbehave. Two working options: `createWebHashHistory()` (zero setup, ugly URLs, invisible to users in a desktop shell), or register a custom scheme with `registerSchemesAsPrivileged({ standard: true, secure: true })` + `protocol.handle('app', …)` that serves `index.html` for unknown paths, then `createWebHistory()`. `createMemoryHistory()` also works but does **not** perform the initial navigation — you must `router.push()` after `app.use(router)`, and you lose back/forward.

5. **Electron cannot do real Liquid Glass — costly (a design decision, not a bug).** Through 45, the entire glass-adjacent surface is: `vibrancy` (only the NSVisualEffectView materials: `titlebar`, `selection`, `menu`, `popover`, `sidebar`, `header`, `sheet`, `window`, `hud`, `fullscreen-ui`, `tooltip`, `content`, `under-window`, `under-page`, `appearance-based`), `visualEffectState`, `transparent`, `backgroundColor` with alpha, `titleBarStyle: hidden | hiddenInset | customButtonsOnHover`, `trafficLightPosition` / `setWindowButtonPosition`, `roundedCorners`, `setVibrancy(type, { animationDuration })`. `electron.d.ts` at 45.2.3 contains **zero** occurrences of "glass": no `NSGlassEffectView`, no Liquid Glass material, no glass button/segmented/toolbar styles, no per-element glass. Also note NSVisualEffectView blurs **what is behind the window** (desktop, other apps), not your own DOM — so "glass sidebar floating over app content" is not achievable with vibrancy at all.

6. **Practical Liquid Glass fallback — minor to implement, must be scoped.** Use `titleBarStyle: 'hiddenInset'` + `trafficLightPosition` for the inset chrome, `vibrancy: 'sidebar'` + `transparent: true` + `backgroundColor: '#00000000'` if you want true desktop blur behind the whole window, and CSS `backdrop-filter: blur()/saturate()` for in-app glass panels over your own content. Use `-electron-corner-smoothing` (Electron's own CSS rule) for Apple-style continuous corners. Add a 1px inset white border plus a top gradient for the specular edge. Known limit: transparent windows cannot be clicked through ([#1335](https://github.com/electron/electron/issues/1335)).

7. **electron-vite 6 does not know Electron 45 — minor.** Its target map ends at 44, and the fallback for an unknown major is `Object.values(...).reverse()[0]`, i.e. the _oldest_ entry: Chrome 108 / Node 16.17. Builds still work but are over-transpiled. Pin `build.target` explicitly (`chrome156` / `node24`) until electron-vite ships a 45 entry.

8. **pnpm 12 ignores `node-linker=hoisted` in `.npmrc` — costly.** Since pnpm 12, layout settings are read only from `pnpm-workspace.yaml` (`nodeLinker: hoisted`), and `.npmrc` values for them are silently ignored. Also, hoisting is no longer necessary: electron-builder has a dedicated pnpm collector (handles the virtual store, `link:` packages, deduped entries) and v27 documents packaging pnpm store symlinks by real path. Prefer the default isolated linker; if you do hoist, put the setting in `pnpm-workspace.yaml`.

9. **Native module + pnpm store path escapes the workspace — costly.** electron-builder only packages symlinked files whose real path is inside the workspace or the pnpm store. `pnpm link`, `file:../lib`, or a global virtual store outside the repo fails the build (`ERR_ELECTRON_BUILDER_FILE_OUTSIDE_WORKSPACE`).

10. **Playwright `_electron` is experimental and fuses can break it — costly.** `electron.launch({ args: ['out/main/index.js'] })` must point at the built main entry, not the electron-vite dev server. If you enable Electron fuses, `EnableNodeCliInspectArguments` must stay `true` or launches time out. Native `dialog` calls are not intercepted; stub them through `electronApp.evaluate()`.

11. **Drizzle docs now describe v1, your install is 0.45 — minor.** The published site carries a v1.0 upgrade banner and "Option 4" runtime-migration examples that differ from the 0.45 API. Cross-check the versioned docs before copying snippets.

12. **Tailwind v4 + shadcn-vue needs no `tailwind.config.js` — minor, but the init flow is different.** `@import "tailwindcss"` in one CSS file, `@tailwindcss/vite` in the renderer Vite config, theme tokens in `@theme`. shadcn-vue's Oct-2026 release moved `cn` into the `cn` package (Tailwind-v4 merge rules) — new components import `cn` from `cn`, old projects keep `@/lib/utils`. Don't hand-write `tailwind.config.js`; nothing reads it.

13. **TypeScript 7 is the native compiler and the Vue stack cannot use it — blocker, found 2026-11-17.** `typescript@7` is the Go port: `require('typescript')` exports only `{ version, versionMajorMinor }`, `lib/tsc.js` is a 609-byte `execve` launcher for a platform binary, and the classic compiler API is replaced by an `unstable/*` surface (`fs`, `ast`, `sync`, `async`, `proto`). `vue-tsc` is a shim over the JS compiler, not a checker: it resolves `typescript/lib/tsc` — refused by the exports map with `ERR_PACKAGE_PATH_NOT_EXPORTED`, the failure that surfaces first — and then patches `createProgram` in process, so `@volar/typescript` has no program object left to patch. `typescript-eslint` sits behind the same wall, peering `>=4.8.4 <6.1.0`. Both halves are upstream work. Measured cost of ignoring the wall: `tsgo` typechecks `tsconfig.node.json` in 0.12s against TS 5.9's 0.72s and fails outright on `.vue`, so a two-compiler tree buys about 0.6s. Stay on 5.9.3 and retry when Volar ships TS 7 support.

## Could not verify

- Whether electron-builder 26.18.0's _default_ smart-unpack already covers better-sqlite3 without explicit `asar.unpack` (docs still instruct it explicitly — assume you must).
- Any Electron RFC/PR tracking `NSGlassEffectView`; nothing appeared in the 40–45 release notes or the current API surface.

## Sources

- Electron releases feed — https://releases.electronjs.org/releases.json
- Electron v45.2.3 README (platform support) — https://github.com/electron/electron/blob/v45.2.3/README.md
- Electron 45 release notes — https://www.electronjs.org/blog/electron-45-0
- Window options / vibrancy / titleBarStyle — https://github.com/electron/electron/blob/v45.2.3/docs/api/structures/base-window-options.md
- `-electron-corner-smoothing` — https://github.com/electron/electron/blob/v45.2.3/docs/api/corner-smoothing-css.md
- Protocol / standard schemes — https://github.com/electron/electron/blob/v45.2.3/docs/api/protocol.md
- electron-vite changelog (v6.0.0) — https://github.com/alex8088/electron-vite/blob/master/CHANGELOG.md
- electron-vite dependency handling — https://electron-vite.org/guide/dependency-handling
- better-sqlite3 v13.0.0 release (N-API) — https://github.com/WiseLibs/better-sqlite3/releases/tag/v13.0.0
- better-sqlite3 troubleshooting (Electron, asar) — https://github.com/WiseLibs/better-sqlite3/blob/master/docs/troubleshooting.md
- electron-builder troubleshooting (native modules, asar) — https://www.electron.build/docs/troubleshooting
- electron-builder contents / pnpm symlinks — https://www.electron.build/docs/contents
- electron-builder CLI (`install-app-deps`) — https://www.electron.build/docs/cli
- Drizzle migrations — https://orm.drizzle.team/docs/migrations
- shadcn-vue Vite install (Tailwind v4) — https://www.shadcn-vue.com/docs/installation/vite
- shadcn-vue changelog (`cn`, Tailwind v4 rules) — https://www.shadcn-vue.com/docs/changelog
- Vue Router history modes — https://router.vuejs.org/guide/essentials/history-mode.html
- Playwright Electron (experimental) — https://playwright.dev/docs/api/class-electron
- Vitest projects — https://vitest.dev/guide/projects
- pnpm settings (`nodeLinker`) — https://pnpm.io/settings
