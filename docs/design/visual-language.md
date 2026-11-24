# Visual language

Graphite & Sage: a cool-neutral interface with a single desaturated sage accent, in light and dark, styled so a macOS user reads it as a native app rather than a web page. "Liquid Glass" here means an _imitation_ with stated limits — Electron exposes `vibrancy` and CSS `backdrop-filter`, not `NSGlassEffectView`.

**Values live in [`src/tokens/tokens.json`](../../src/tokens/tokens.json) and nowhere else.** This document fixes roles, rules and scales; it does not restate hex codes, and neither should any screen. [`docs/prototypes/visual-language`](../prototypes/visual-language/index.html) renders every token, both themes, three sample surfaces and a live contrast meter.

## Scope

Owned here: colour roles, type scale, spacing, sizing, radii, elevation, motion, theme mechanics, window chrome, glass policy, the ban list.

| Concern                                                               | Owner                                                                                               |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Screen composition — which surface exists, what a split view contains | [`skills-ux.md`](../product/skills-ux.md) for the Skills section; the remaining screens are unowned |
| Copy and tone                                                         | map's Not yet specified                                                                             |
| Icon set                                                              | `@lucide/vue` (the maintained package; `lucide-vue-next` is deprecated)                             |
| Accessibility audit, broader than contrast                            | post-MVP                                                                                            |

## Principles

1. **Tone over colour.** Hierarchy comes from surface, border and type — not from hue. The accent marks an action, it does not decorate.
2. **One accent.** Sage is the only brand colour. Status colours exist and are never used decoratively.
3. **Hairlines before shadows.** A 1px border carries an edge; a shadow only lifts a floating surface.
4. **Glass only where the desktop can show through.** Where it cannot, the surface is opaque, and no blur is used to pretend otherwise.
5. **Measured, not asserted.** The prototype computes every contrast pair from computed styles and fails loudly if one drops below its floor.

## Colour

Semantic names only. A raw ramp may exist inside `tokens.json`, but nothing outside it may reference a ramp step directly.

| Token                                   | Role                                                                                                   |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `canvas`                                | the window background, behind every content surface                                                    |
| `surface`                               | content surfaces: cards, list backgrounds, detail panes                                                |
| `surface-raised`                        | a surface that floats above `surface` without a shadow                                                 |
| `border`, `border-strong`               | separators: 1.3:1 and 1.6:1 against a surface — decorative edges, never the only boundary of a control |
| `border-control`                        | input and segmented-control outlines; measures ≥3:1 against both `surface` and `canvas`                |
| `text`                                  | primary text                                                                                           |
| `text-muted`                            | secondary text: descriptions, statuses, metadata                                                       |
| `text-subtle`                           | tertiary text: paths, hashes, timestamps                                                               |
| `accent`                                | fills, 1px borders, selection backgrounds, the focus ring's base                                       |
| `accent-hover`, `accent-press`          | interaction states of an accent fill                                                                   |
| `accent-strong`                         | **all accent-coloured text**, and the focus ring                                                       |
| `accent-tint`                           | selection and hover wash behind content                                                                |
| `on-accent`                             | the label on an accent fill                                                                            |
| `status-broken`, `status-drifted`       | the two statuses that demand attention                                                                 |
| `glass-tint`, `glass-hairline`, `scrim` | the glass surfaces and the dialog scrim                                                                |

Three rules make the palette safe:

- **Small text is never `accent`.** The accent is a mid-luminance sage that passes 3:1 against a surface (enough for a border or a ring) but not 4.5:1 (not enough for text). Links, small icon-plus-label text and anything text-sized use `accent-strong`. The prototype measures both, and this is exactly the pair the design fails on if it is ignored.
- **`on-accent` is a label, so it must clear 4.5:1 on `accent`, `accent-hover` and `accent-press`.** That is why the accent ramp sits where it does: a lighter sage forces a dark label, and a dark label loses contrast as the fill darkens on hover and press. Changing the accent means re-checking all three states, not just the base.
- **A control's boundary is `border-control`, never `border-strong`.** Separators need no floor; the outline that tells a user "this is a field" is a 3:1 pair, measured on both `surface` and `canvas`.
- **Status is never colour alone.** Managed and Detected are neutral text; Drifted and Broken carry a shape (triangle, alert) and a label as well as a colour.
- **Contrast floors**: 4.5:1 for text, 3:1 for non-text UI, measured in both themes. Tertiary text sits at the 4.5 floor rather than below it — `text-subtle` is dim, not disabled.

## Type

System families only, because the app is offline by acceptance criterion: `--font-ui` (SF Pro through `-apple-system`) and `--font-mono` (SF Mono through `ui-monospace`) for paths, hashes and sizes.

**Base size is 13px.** 16px makes a native-feeling macOS app read as a web page, and the app's densest surfaces are lists of skills and paths.

| Step                         | Role                                        |
| ---------------------------- | ------------------------------------------- |
| `display` 32                 | Dashboard count, empty-state hero           |
| `title-1` 24                 | screen title                                |
| `title-2` 20                 | detail pane title                           |
| `title-3` 17                 | section header, dialog title, toolbar title |
| `body` 15 / `body-medium` 15 | long descriptions, dialog body              |
| `base` 13 / `base-medium` 13 | the default: rows, labels, controls         |
| `small` 12                   | metadata, hints                             |
| `caption` 11                 | status chips, uppercase section labels      |
| `mono` 12                    | paths, hashes, file sizes                   |

Weights are 400, 500 and 600 only; 600 is reserved for titles and section headers, never for a row. Numbers that a user compares — counts, file sizes, hashes — use `font-variant-numeric: tabular-nums`. Uppercase captions carry `tracking-overline`; nothing else is letter-spaced.

## Space, size, radius

A 4pt grid with a doubling step: 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64. Controls are 20 / 24 / 28 / 32 tall; a sidebar row is 28, a list row is 32, a toolbar is 52, the sidebar is 240 wide, the Skills filter is 200 wide, the frontmatter key column is 160 wide, the install sheet is 480 wide and the agent popover is 288 wide. Gaps inside a row are 8 or 12; gaps between groups are 16 or 24.

One radius scale — 4 control, 6 input, 8 card, 10 popover, 12 sheet, plus pill — and no per-view invention. macOS draws continuous corners; CSS cannot, so radii are plain and small enough that the difference does not read. The window itself gets `-electron-corner-smoothing`.

## Elevation

Three levels and no glow: **flat** (hairline only), **popover** (`0 4px 12px` plus `0 1px 2px`), **sheet** (`0 16px 40px`). In dark, borders carry more of the edge and shadows soften — the same three tokens, since shadow strength is set per theme in CSS rather than by a second scale. Nothing casts a shadow onto content it does not float above.

## Motion

Durations 90 / 150 / 220 ms, ceiling 320. Enter `cubic-bezier(0.2, 0, 0, 1)`, exit `cubic-bezier(0.4, 0, 1, 1)`. Only opacity, transform, background and border colours animate — never layout, never height. `prefers-reduced-motion` collapses every duration to 0. Infinite animation is permitted for exactly one thing: an indeterminate progress indicator during a scan or a write.

## Themes

Three values — light, dark, system — resolved by `nativeTheme` and written as `data-theme` on the root **before first paint**. Consequences:

- **One block per theme in CSS.** `tokens.css` emits `[data-theme="light"]` and `[data-theme="dark"]` and no `prefers-color-scheme` block; a media-query fallback would be a second copy of the dark values, which is a second source of truth.
- **The window is created hidden** (`show: false` until `ready-to-show`) with `backgroundColor` set to the resolved `canvas`, so there is no white flash and no vibrancy showing through an opaque paint.
- **The vibrancy material is chosen per resolved theme**, and the sidebar column must not paint a background of its own — that single rule is what makes translucency real instead of simulated.

## Window chrome

`titleBarStyle: 'hiddenInset'` with the traffic lights at the token position, the sidebar extending under the titlebar, and a 52px toolbar inside the content column. The macOS scroll-edge effect is imitated with a 24px `canvas`-to-transparent fade under the toolbar — a mask, not a decorative gradient.

## Glass

| Surface                                             | Mechanism                                                                                                |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Sidebar                                             | real `vibrancy: 'sidebar'` with `visualEffectState: 'followWindow'`; the desktop genuinely shows through |
| Titlebar region                                     | the same vibrancy, since the sidebar extends under it                                                    |
| Floating overlays (popover, sheet, command palette) | CSS `backdrop-filter: blur(20px) saturate(180%)` over `glass-tint`, with a half-pixel `glass-hairline`   |
| Content surfaces                                    | **opaque, always**                                                                                       |

Limits, stated rather than discovered: no lensing or refraction at the window edge, no specular highlight that tracks the pointer, no morphing between shapes, no glass over glass, and no depth-of-field on content behind a panel. If `vibrancy` is unavailable, the sidebar falls back to `canvas` with an `accent-tint` selection — it never fakes glass with a blur.

## Bans

Written as rules, not preferences:

- No decorative gradients. Fades and masks only.
- No webfonts and no remote assets. The app makes no outbound request.
- One accent. Status colours never decorate.
- No glass on glass, and no glass on content.
- No glow, no text shadow, no neon.
- No parallax, no bouncing, no scroll-jacking. Infinite animation only for indeterminate progress.
- No colour as the sole carrier of status.
- No emoji icons, no custom scrollbars, no per-view radii.
- No dark-only designs: every surface exists in both themes.
- No accent-coloured text below 15px — use `accent-strong`.

## Verifying a change

```
cd docs/prototypes/visual-language
node build.mjs          # tokens.json → tokens.css
```

Open `index.html` through any static server (the page uses a linked stylesheet, so `file://` is enough) and toggle the theme. The contrast table is computed from the live computed styles, so a value that breaks a floor shows `FAIL` and logs to the console — the pair list in the page must grow whenever a new text-on-surface pair is introduced.

The prototype is disposable: no framework, no build of the app, no screenshots in git. The Skills prototype in [`docs/prototypes/skills`](../prototypes/skills/index.html) consumes the same `tokens.json` through its own copy of the builder, and this page's sample surface is kept in step with [`skills-ux.md`](../product/skills-ux.md) instead of drifting on its own.

## Composition belongs to the screens

A screen document may decide composition, density within these scales, and which surface a control sits on. It may not introduce a colour, a type step, a radius, an elevation, a duration or a glass surface that is not here — if it needs one, the token file changes first, and this document with it. `size-list-width`, `size-filter-width`, `size-key-column-width`, `size-sheet-width` and `size-popover-width` were added this way, on the way to [`skills-ux.md`](../product/skills-ux.md).
