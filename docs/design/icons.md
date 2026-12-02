# Icons and marks

Two kinds of picture sit in the interface: interface glyphs from Lucide, which follow the type and the theme, and agent marks, which are other companies' trademarks and follow nothing of ours. The app icon is a third kind, artwork rather than an interface glyph; its mark also appears in the sidebar brand (see [App icon](#app-icon)).

## Interface glyphs

`@lucide/vue` is the set — the maintained package; `lucide-vue-next` is deprecated. One stroke weight: 1.5, passed at the call site rather than set by an icon wrapper. A shared affordance such as `RevealButton` passes it once on behalf of every call site it owns.

| Size | Job                                                                                 |
| ---- | ----------------------------------------------------------------------------------- |
| 14   | inline with text: a row's chevron, a status shape, a field's affordance             |
| 16   | the default: navigation rows, buttons, notices, a card's icon chip                  |
| 20   | one per surface: an empty state, a hero, a large tile                               |
| 22   | a control glyph, where the glyph is the control's face: the rail's collapse control |

Rules:

- Glyphs inherit `currentColor`. A glyph beside text takes that text's colour; a glyph that is deliberately quieter takes `text-ink-subtle`; a glyph carrying status takes its status colour, and nothing else recolours a glyph.
- No emoji as an icon, no icon font, no hand-drawn SVG where Lucide has the glyph. A missing glyph is a dependency decision, not a drawing.
- An icon-only control carries `aria-label`; a decorative glyph carries `aria-hidden="true"`.
- A glyph never sits on colour except inside an `IconTile`.
- A glyph inside `Button` is sized by the button (`[&_svg]`), so `:size` alone is overridden; pass a `size-*` class only for the exception. Elsewhere pass `:size` and `:stroke-width="1.5"`.
- Sizes are not tokens. They belong to the glyph's job, so there is no `--ds-icon-*` name to reach for and no reason to add one.

## Agent marks

Five agents have marks: Claude Code, Codex, OpenCode, Cursor and GitHub Copilot. The files under `src/renderer/src/assets/agents/` are upstream artefacts, vendored byte-for-byte so the app never fetches them.

| Mark           | Files                                         | Upstream source                                                                   | Terms                                                                                                                           |
| -------------- | --------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code    | `claude-code.svg`                             | `https://claude.ai/favicon.svg`                                                   | Anthropic trademark guidelines: use only in pre-approved material; no alterations                                               |
| Codex          | `codex-on-light.svg`, `codex-on-dark.svg`     | `OpenAI-Logos-2025.zip` → `SVGs/OpenAI-black-monoblossom.svg` (and white)         | OpenAI brand terms: secondary to our own name, permission revocable; **no Codex glyph exists**, so the OpenAI Blossom stands in |
| OpenCode       | `opencode.svg`                                | `github.com/sst/opencode` → `packages/identity/mark.svg`                          | MIT repository licence; no brand page published                                                                                 |
| Cursor         | `cursor-on-light.svg`, `cursor-on-dark.svg`   | `cursor-brand-assets.zip` → `General Logos/Cube/SVG/CUBE_2D_LIGHT.svg` (and dark) | Cursor brand page: "represent Cursor consistently and accurately"; no usage terms published                                     |
| GitHub Copilot | `copilot-on-light.svg`, `copilot-on-dark.svg` | `brand.github.com/GitHub_Logos.zip` → `Copilot_Icon_Black.svg` (and white)        | GitHub logo guidelines: identification only, never as our product icon, no colour changes                                       |

Retrieved 2026-11-24. All eight files are the upstream artefacts byte-for-byte; the theme variants are separate upstream files, not a CSS filter and never a `fill` override.

- **No modification of any kind.** No recolouring, no path edits, no cropping, no filters. Anthropic's spark is one brand-coloured file and OpenCode's mark is one dark chip, so neither has a theme variant — and neither gets one.
- **`-on-light` / `-on-dark` is not a preference.** GitHub, OpenAI and Cursor publish a separate file per background, so a theme swap is a second upstream asset.
- **A mark is a trademark of its owner, not a licensed asset of this project.** It identifies a product this app reads. It never appears in navigation, never as this app's own icon, and never carries a status or an accent colour.
- **A mark is measured by its ink, not by its box.** It shares a slot with a glyph but is not one: OpenCode's asset paints a full-bleed chip, which reads heavier than a glyph that leaves whitespace around itself. Draw the OpenCode chip one step below the slot's glyph size — 16 where a glyph would be 20 — centred, and never enlarge it to compensate.
- Marks are assets, not tokens. They keep their own colour and have no place in `tokens.json`.

## App icon

The app icon has two sources, because macOS reads it two ways:

- **`build/icon.svg` is the legacy master**: concept B. Rows, three rounded bars with the shortest in sage. `pnpm icon` rasterises it into `build/icon.iconset/` and assembles `build/icon.icns` with `iconutil`. The artwork pre-rounds its own squircle — 824 of a 1024 canvas, radius 0.225 of the body — because macOS does not mask app icons and Tahoe boxes a full-bleed square. macOS 13–15 use this file (the app's floor is macOS 13), and so does the mounted DMG.
- **`build/AppIcon.icon/` is the appearance-aware master**: a hand-authored Icon Composer bundle. `Assets/glyph-light.svg`, `glyph-dark.svg` and `glyph-tinted.svg` are a transparent glyph — three rounded bars, no body plate — and `icon.json` picks one per appearance. macOS supplies the plate: light gets the pale square, dark the near-black one, and tinted takes the user's tint. `pnpm icon` compiles the bundle with `xcrun actool` into `build/Assets.car`.

`build/Assets.car` is committed. It is the only new artefact `electron-builder` needs beyond the legacy `.icns`: the catalog is copied into `Contents/Resources` through `extraResources` and named by `mac.extendInfo.CFBundleIconName: AppIcon`, while `mac.icon` still supplies `icon.icns` for macOS 13–15. A normal build and CI therefore need no Xcode. Regenerating the catalog needs an Xcode with `.icon` support (Xcode 26 or later); Icon Composer itself is not a dependency — the bundle is plain JSON and SVG. To preview the six renditions while editing, use `ictool` from Xcode's Icon Composer application.

`actool` embeds identifiers, so a regeneration rewrites `build/Assets.car` even when the artwork is unchanged. Review the renditions, not just the binary diff.

The legacy icon's four colours are the light-appearance `surface`, `border`, `text` and `accent` values copied into the SVG. The catalog's glyphs use the same `text` and `accent` values for light, their dark-appearance counterparts for dark, and a white/grey pair for tinted. An asset cannot read `tokens.json`, so this is the documented exception to "every colour lives in `tokens.json`". The throwaway concepts remain in `docs/prototypes/icon/`.

The interface shows the same mark in the sidebar brand. The bar geometry in `AppLogo` comes from the appearance-aware `glyph-*` masters; the plate belongs to the brand slot, so its padding is tighter than the Dock icon's. The plate uses `surface` and `border`, the bars `text` and `accent`, so `data-theme` swaps light and dark without a second asset or a runtime theme check, and the dark plate stands in for the one macOS supplies. Change the mark in `build/icon.svg` and the `glyph-*` files together with `AppLogo` so the Dock, Finder and sidebar stay one drawing.
