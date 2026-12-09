# UI components

Every component under `src/renderer/src/components/ui/` comes from the shadcn-vue registry and is then patched to this repo's contracts. The registry is a source of behaviour — primitives, accessibility, composition — not of values: its colours and its type and space steps belong to another project's palette. Values come from [`tokens.json`](../../src/tokens/tokens.json), and [`DESIGN.md`](DESIGN.md) owns how a component looks and is used.

A few in-house primitives the registry does not provide, such as `RowHighlight`, `SidebarToggleIcon`, `SidebarRestore`, `ProgressBar` and `SidebarFooter`, live beside the ported set and keep the same contracts; they are written here, not fetched.

A component added straight from the registry breaks the build or lands in review as a known violation. These are the contracts it keeps.

## Contracts

- **Script shape.** `<script setup lang="ts">`, blocks in template → script → style order (eslint `vue/block-order`), arrow functions throughout (`func-style`).
- **Folder per component, no barrel.** `ui/Dialog/Dialog.vue`; variants live in `Dialog/variants.ts`; call sites import the `.vue` file by path. macOS is case-insensitive, so a case-only rename goes through a temporary name and `git ls-files` proves it landed — two folders that differ only in case check out as one shadowing the other on Linux.
- **Flat props.** A local interface carries `as?: string | Component`, `asChild?: boolean` and the component's own props. `interface Props extends PrimitiveProps` does not compile — the SFC compiler cannot resolve an imported base interface, and the build fails with `Failed to resolve extends base type` — so the two composition props are spelled out instead.
- **`type="button"` by default**, so a button inside a form never submits. An `asChild` button renders its child and passes no `type` at all.
- **`data-testid` passes through.** Attributes land on the element a caller means; a wrapper that would swallow them sets `inheritAttrs: false` and binds `$attrs` to that element.
- **A navigable row is a link.** A row with `to` renders `RouterLink` and gains `aria-current`; a row without one is a `div`, not a click handler on a box.
- **Fields are `v-model`-able** and carry this repo's focus ring, `aria-invalid` border and disabled treatment. A field the shell focuses from a shortcut exposes `focus()`; callers do not reach into its DOM.
- **`Button` keeps `as`/`asChild`** (`AboutView` and `NotFoundView` use it), plus `data-variant` (`test/unit/skills-remove.test.ts`) and `data-size` (`test/unit/ui-components.test.ts`).
- **A size step is a button's box.** Variants merge with the call site's class through this repo's `cn`, so a call site whose box no size step provides wins without an important modifier: `SidebarFooter` sets `h-control-lg` to keep `md`'s padding at 28px, `size-control-xl` is the rail's circle, and the icon-only reveal keeps `size-control-lg` so it matches the menu control beside it. Those are the only three; nothing else overrides a variant class.
- **Tokens only.** Every colour, type step, space step, radius, elevation and duration is a `--ds-*` token reached through [`theme.css`](../../src/renderer/src/styles/theme.css); nothing introduces a value the token file does not have. `scripts/check-structure.mjs` rejects an arbitrary Tailwind value outside the vendored `components/ui` set, and rejects a `var()` read in a class attribute anywhere — the registry owns its values, but the tokens are this repo's.
- **One theme mechanism.** `data-theme` selects both palettes, so `dark:` utilities are stripped; a second mechanism would be a second palette.
- **One focus ring.** [`base.css`](../../src/renderer/public/base.css) draws it on `accent-strong`, which clears 3:1 against every background it is drawn over in both themes. A component that strips `outline-none` or carries its own `focus-visible:ring-*` removes the ring for keyboard users the moment that class is dropped.
- **A menu is keyboard-operable.** `Menu` moves focus among its items with `ArrowUp`/`ArrowDown`/`Home`/`End`; the caller focuses the first item when it opens and returns focus to the trigger when it closes, on Escape or on selection.
- **`cn` is a seam, not a place for logic.** [`lib/cn.ts`](../../src/renderer/src/lib/cn.ts) is the only `cn`: it registers this repo's colour roles, type steps and control sizes with the merge engine, so their utilities merge as what they are. Conditions and per-call-site tuning stay out of it.
- **Tones are semantic.** A `Notice` warning is the drifted attention pair; `broken` adds the broken tint, the triangle and `role="alert"`, so severity is never carried by colour alone. A new tone brings its measured pair.
- **Dismissal is opt-in and caller-owned.** `Notice` renders no close control unless `is-dismissible` is set; then it exposes a named `Dismiss notice` button and one `dismiss` event. The component holds no hidden state, so the caller decides whether dismissal lasts a launch or a route.
- **The one infinite animation is `ProgressBar`.** It is decorative (`aria-hidden`) because the caller's status text says what is happening; its pulse uses `motion.indeterminate` and reduced motion paints the full rule without movement.

`SidebarBrand` opens the column: a mark and the wordmark, with the mark alone in the rail. The default mark is a glyph on the dark tile; `is-bare` hands the slot a mark that carries its own plate, which is how the shell shows the app icon ([icons.md](icons.md), App icon).

## Shell surfaces

`components/ScanFailureBanner` is shell-owned, not `ui`: it is the pinned whole-scan failure banner above the content column ([ADR 0014](../adr/0014-shell-chrome-rail-header-drag.md)), so it keeps the flat props, token and `data-testid` contracts but lives outside `ui`. Its `ds-no-drag` root keeps `Rescan` clickable inside the window's drag region.

The shell mounts it only while `AppState.lastScanOutcome` is a failure; the component passes the copy and its one `rescan` event, and a successful import removes it. Audit F-07's outcome now lives in the state, so the guide demonstrates the same component the shell mounts rather than a passive variant.

## Adding one

```sh
pnpm dlx shadcn-vue@2.9.0 add <name> --yes --overwrite
```

Then hold it to the contracts above — folder and file names, template first, flat props, token mapping, no `dark:`, no ring classes, `cn` checked — and run `pnpm check`. When the change is visible, `pnpm screens` completes first-run Setup by skipping it, writes one PNG per route and theme to `test-results/screens/` from the packaged app, then renders the dark Dashboard, Skills, Backups and About at the app's 1200 x 800 default window size inside a macOS frame (rounded corners, traffic lights, drop shadow) and writes those to `docs/screenshots/` as the images the README uses. The script asserts the packaged app's version matches `package.json` before it captures, and `pnpm screens` rebuilds first, so the images come from the current source.

## Why not run `init`

`shadcn-vue init` rewrites the CSS entry with its own `:root` variable block. That is exactly the second source of truth [`DESIGN.md`](DESIGN.md) bans, and it would replace the mapping in `theme.css` that points the shadcn vocabulary at the tokens.

## Configuration the CLI needs

`components.json` holds the aliases. The CLI resolves them from the **root** `tsconfig.json`, so that file repeats the `@/*` path that `tsconfig.web.json` already declares; without it the CLI fails with `resolvedPaths: Required`.
