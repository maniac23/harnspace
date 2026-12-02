# Graphite & Sage

The design system: a cool-neutral interface with one desaturated sage accent, hairline edges and a macOS window costume. "Liquid Glass" here means an _imitation_ with stated limits — Electron exposes `vibrancy` and CSS `backdrop-filter`, not `NSGlassEffectView`.

This document is normative for how the system looks and is used. **It states no value.** Every colour, type step, space, size, radius, elevation and duration lives in [`src/tokens/tokens.json`](../../src/tokens/tokens.json); this document names roles and rules, and a screen that needs a new value changes the token file first.

## Where things live

| Path                                                                                   | Owns                                                                                                                                                                                                      |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`src/tokens/tokens.json`](../../src/tokens/tokens.json)                               | every value: colour, type, space, size, radius, elevation, motion, glass, chrome                                                                                                                          |
| [`src/tokens/build.mjs`](../../src/tokens/build.mjs)                                   | writes `tokens.css` for the renderer and for the script-free error page; never edit output                                                                                                                |
| [`src/tokens/contrast.ts`](../../src/tokens/contrast.ts)                               | the 23 measured pairs and WCAG 2.2's algorithm, shared by the unit test and the guide                                                                                                                     |
| [`src/renderer/src/styles/theme.css`](../../src/renderer/src/styles/theme.css)         | the one place tokens become Tailwind utilities and the shadcn vocabulary                                                                                                                                  |
| [`src/renderer/public/base.css`](../../src/renderer/public/base.css)                   | reset, focus ring, selection                                                                                                                                                                              |
| [`src/renderer/src/styles/utilities.css`](../../src/renderer/src/styles/utilities.css) | the shared utilities: `ds-interactive`, `ds-overline`, `ds-tabular`, `ds-glass`, `ds-row-highlight`, `ds-sidebar-fade`, `ds-sidebar-shell`, `ds-sidebar-icon`, `ds-progress-bar`, `ds-drag`, `ds-no-drag` |
| [`src/renderer/src/components/ui/`](../../src/renderer/src/components/ui/)             | the components; [`components.md`](components.md) holds the contracts they keep                                                                                                                            |
| [`docs/design/guide/`](guide/)                                                         | the guide: the scales and every component state, both themes, contrast measured live                                                                                                                      |
| [`test/unit/contrast.test.ts`](../../test/unit/contrast.test.ts)                       | the executable contrast floor                                                                                                                                                                             |
| [`icons.md`](icons.md)                                                                 | the interface glyphs, their sizes, and the five agent marks                                                                                                                                               |
| [`visual-language.md`](visual-language.md)                                             | a pointer, kept so old links land on the owner that replaced it                                                                                                                                           |

```sh
pnpm tokens    # tokens.json → tokens.css, both targets
pnpm guide     # the guide in a browser, at its own Vite root
pnpm check     # format, lint, typecheck, unit (including contrast), packaged e2e
```

## Principles

1. **Tone over colour.** Hierarchy comes from surface, border and type — not from hue. The accent marks an action, it does not decorate.
2. **One accent.** Sage is the only brand colour. Status colours exist and are never used decoratively.
3. **Hairlines before shadows.** A border carries an edge; a shadow only lifts a floating surface.
4. **Glass only where the desktop can show through.** Where it cannot, the surface is opaque, and no blur is used to pretend otherwise.
5. **Measured, not asserted.** Contrast is computed in both themes, by a build step and by the guide, and fails loudly.

## Colour

Semantic names only. A raw ramp may exist inside `tokens.json`, but nothing outside it may reference a ramp step directly.

| Token                                                            | Role                                                                                                                     |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `canvas`                                                         | the window background, behind every content surface                                                                      |
| `surface`                                                        | content surfaces: cards, list backgrounds, detail panes                                                                  |
| `surface-raised`                                                 | a surface that floats above `surface` without a shadow                                                                   |
| `border`, `border-strong`                                        | separators — decorative edges, never the only boundary of a control                                                      |
| `border-control`                                                 | input and segmented-control outlines; clears 3:1 against both `surface` and `canvas`                                     |
| `text`                                                           | primary text                                                                                                             |
| `text-muted`                                                     | secondary text: descriptions, statuses, metadata                                                                         |
| `text-subtle`                                                    | tertiary text: form hints, paths, hashes, timestamps                                                                     |
| `accent`                                                         | fills, borders, selection backgrounds, the focus ring's base                                                             |
| `accent-hover`, `accent-press`                                   | interaction states of an accent fill                                                                                     |
| `accent-strong`                                                  | **all accent-coloured text**, and the focus ring                                                                         |
| `accent-tint`                                                    | selection and hover wash behind content                                                                                  |
| `on-accent`                                                      | the label on an accent fill                                                                                              |
| `status-ok`, `status-ok-dot`, `status-ok-tint`                   | installed, available, and a healthy or detected chip                                                                     |
| `status-drifted`, `status-broken` (+ their tints)                | the two statuses that demand attention                                                                                   |
| `glass-tint`, `glass-sidebar`, `glass-hairline`, `scrim`         | the glass surfaces and the dialog scrim                                                                                  |
| `chrome-close`, `chrome-minimize`, `chrome-zoom`, `chrome-glyph` | the traffic lights' system-matching fills and the glyph that appears on hover; presentational only, scoped to the window |

Rules that make the palette safe:

- **Small text is never `accent`.** The fill is a mid-luminance sage that clears the non-text floor against a surface, not the text floor. Links, small icon-plus-label text and anything text-sized use `accent-strong`. This is the pair the design fails on first if it is ignored.
- **`on-accent` is a label, so it must clear the text floor on `accent`, `accent-hover` and `accent-press`.** That is why the accent ramp sits where it does: a lighter sage forces a dark label, and a dark label loses contrast as the fill darkens on hover and press. Changing the accent means re-checking all three states, not just the base.
- **A control's boundary is `border-control`, never `border-strong`.** Separators need no floor; the outline that tells a user "this is a field" is measured on both `surface` and `canvas`.
- **Status is never colour alone.** Managed and Detected keep their word and a dot; Drifted and Broken add a shape as well as a colour. An unresolved recovery borrows the Broken pair for its "Unresolved" label because it is an attention condition, not a fifth status.
- **`text-subtle` is dim, not disabled.** It sits at the text floor rather than below it.

### Contrast

WCAG 2.2, measured in both themes:

| Criterion                 | Level | Floor      | Applies to                                  |
| ------------------------- | ----- | ---------- | ------------------------------------------- |
| 1.4.3 Contrast (Minimum)  | AA    | 4.5:1 text | all text, both themes                       |
| 1.4.6 Contrast (Enhanced) | AAA   | 7:1 text   | all text pairs, both themes                 |
| 1.4.11 Non-text Contrast  | AA    | 3:1        | control boundaries, focus ring, status dots |

The system does not take WCAG's large-text allowance: every text step is measured at the text floor, in both themes.

The system targets AAA, and the cost is stated rather than hidden:

- **The sage is deep enough for its own label.** The accent ramp sits where `on-accent` clears the floor on base, hover and press; a lighter sage would force a dark label, and a dark label loses contrast as the fill darkens.
- **The secondary text ladder is compressed.** `text-muted` and `text-subtle` sit closer together than a looser ramp would allow, so size and weight carry more of the hierarchy than tone does.
- **Status colours are darker in light and lighter in dark**, which removes their pastel range.
- **Glass carries ink only.** Text over a translucent material depends on the desktop behind it; secondary text on glass is not guaranteed and belongs on an opaque pane.

The pair list is one list: [`src/tokens/contrast.ts`](../../src/tokens/contrast.ts) defines it, the unit test measures it against `tokens.json`, and the guide measures it against the computed stylesheet. A new text-on-surface relationship adds a pair in that file, never a pair in a document.

## Type

System families only, because the app is offline by acceptance criterion: the UI family and the mono family, both `tokens.json`'s. The base step is the document root size, smaller than a web default — the densest surfaces are lists of skills and paths.

| Step          | Role                                |
| ------------- | ----------------------------------- |
| `display`     | a count, an empty-state hero        |
| `title-1`     | screen title                        |
| `title-2`     | section header                      |
| `title-3`     | detail, card and dialog title       |
| `body`        | long descriptions, lede             |
| `body-medium` | dialog body, emphasised prose       |
| `base`        | the default: rows, labels, controls |
| `base-medium` | row names, active navigation        |
| `small`       | metadata, hints                     |
| `caption`     | chips, metadata                     |
| `overline`    | uppercase section labels            |
| `mono`        | paths, hashes, file sizes           |

Each step carries its weight from the token, so a title renders as a title wherever the step is used, not only on an `<h1>`. The heaviest weight is reserved for titles and section headers, never for a row; the `overline` section label carries it. Numbers a user compares — counts, file sizes, hashes — use `tabular-nums`. Uppercase section labels use `overline`; uppercase captions carry `tracking-overline`, and nothing else is letter-spaced.

## Space, size, radius

One spacing scale with a half step. Gaps inside a row come from its small steps, gaps between groups from its large ones; no view invents a gap.

| Token                                  | Role                                                                       |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `control-sm` … `control-xl`            | control heights; the smallest is the one spacing-exception control         |
| `row-sidebar`, `row-list`, `row-table` | the three row heights                                                      |
| `sidebar`                              | the open navigation column                                                 |
| `list`, `list-wide`                    | the two list-column widths: the default, and the wide split's              |
| `rail`, `rail-top`                     | the collapsed column, clear of the traffic lights, and the row it reserves |
| `popover`, `sheet`                     | overlay widths                                                             |

There is no toolbar height: the page header replaced the toolbar, and it reserves nothing above itself ([ADR 0014](../adr/0014-shell-chrome-rail-header-drag.md)). The smallest control sits below WCAG 2.5.8's target minimum and survives on the spacing exception — targets are always far enough apart that a target circle never overlaps its neighbour; a denser layout uses a larger control.

One radius scale, no per-view invention:

| Token            | Role       |
| ---------------- | ---------- |
| `radius-control` | control    |
| `radius-row`     | row, field |
| `radius-card`    | card       |
| `radius-popover` | popover    |
| `radius-sheet`   | sheet      |
| `radius-pill`    | pill       |

macOS draws continuous corners; CSS cannot, so radii are plain and small enough that the difference does not read. The window itself gets `glass.cornerSmoothing`.

## Elevation

Three levels and no glow: **flat** (a hairline, no light), **popover** (a small lift), **sheet** (the top layer). In dark, borders carry more of the edge and shadows soften — the same three tokens, since shadow strength is set per theme in CSS rather than by a second scale. Nothing casts a shadow onto content it does not float above.

## Motion

Six durations and a ceiling, named `fast`, `base`, `highlight`, `large`, `shell` and `indeterminate`, with `max` as the ceiling; `ease-enter` on the way in, `ease-exit` on the way out, and `ease-shell` for the sidebar's travel. `indeterminate` is the one duration long enough to read as waiting rather than as an interaction. Only opacity, transform, background and border colours animate — never layout, never height. **One exception: the sidebar's own width and top inset may animate**, because a snapped rail is the flash the motion removes; nothing else may animate layout. `prefers-reduced-motion` collapses every duration to zero; the progress bar then paints its full rule without movement, since the surrounding status text already carries the state. Infinite animation is permitted for exactly one thing: an indeterminate progress indicator during a scan or a write.

## Themes, window and glass

- **Three values — light, dark, system — saved in settings and applied to `nativeTheme.themeSource` before the window exists.** `nativeTheme` resolves them and the document is served with `data-theme` before first paint; later changes arrive as a state push. `system` follows macOS. One block per theme in `tokens.css`; no `prefers-color-scheme` block, because a media-query fallback would be a second copy of the dark values and therefore a second source of truth.
- **The window is created hidden** until it is ready to show, with a transparent backing surface over the native vibrancy and the `glass-sidebar` tint on the document layer, so the material is corrected for the theme and there is no white flash and no opaque paint over the glass. The content column stays opaque `canvas`.
- **The window chrome reads `glass.*` for its mechanics and `chrome` for the traffic lights**: titlebar style, traffic-light position, vibrancy material, scroll-edge fade and corner smoothing from `glass.*`; the lights' fills and hover glyph from the `chrome` roles in the Colour table.
- **The sidebar's traffic-light row and the page header are the drag regions**, marked with `ds-drag`; a screen that carries its own header instead of `PageHeader` — Skills, whose list column is its header — makes that band the drag region ([skills-ux.md](../product/skills-ux.md)). Controls inside them opt out with `ds-no-drag`. Nothing is reserved above the header, and there is no toolbar ([ADR 0014](../adr/0014-shell-chrome-rail-header-drag.md)).

| Surface                                             | Mechanism                                                                                     |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Sidebar                                             | real `vibrancy` with `visualEffectState: 'followWindow'`; the desktop genuinely shows through |
| Titlebar region                                     | the same vibrancy, since the sidebar extends under it                                         |
| Floating overlays (popover, sheet, command palette) | CSS `backdrop-filter` over `glass-tint`, inside a hairline, above the scrim                   |
| Content surfaces                                    | **opaque, always**                                                                            |

Limits, stated rather than discovered: no lensing or refraction at the window edge, no specular highlight that tracks the pointer, no morphing between shapes, no glass over glass, and no depth-of-field on content behind a panel. If `vibrancy` is unavailable, the sidebar falls back to `canvas` with an `accent-tint` selection — it never fakes glass with a blur.

**The sidebar column must not paint a background of its own.** That single rule is what makes translucency real instead of simulated.

## Components

Every component under `src/renderer/src/components/ui/` follows the contracts in [`components.md`](components.md). What each one is for:

| Component                        | Rule                                                                                                                                                                                                                                                                                                                          |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`                         | pill; primary sage, `outline` and `secondary` hairline, `ghost` text, `destructive` outlined. Disabled keeps the tint and drops to muted ink.                                                                                                                                                                                 |
| `Input`, `SearchField`, `Select` | control height, `border-control`, one focus ring on `accent-strong`. Search may carry a shortcut hint.                                                                                                                                                                                                                        |
| `FormRow`                        | optional leading mark, then label and hint left, control right; the hint is `small` in `text-subtle`. Rows are grouped under one hairline divider; the row itself draws no border.                                                                                                                                            |
| `Card`                           | surface, hairline, card radius; optional title row and action. `body` defaults to `padded`; `flush` removes body padding; `list` keeps a divided list inset without restating side padding, with unchanged row vertical spacing. Titled and untitled cards keep their own spacing.                                            |
| `CountCard`                      | one neutral tile, an icon chip, a muted label, the display step for the value, a caption. No multi-hue.                                                                                                                                                                                                                       |
| `IconTile`                       | three sizes and three tones, accent tint by default. The tile is the only place a glyph sits on colour.                                                                                                                                                                                                                       |
| `Pill`                           | `ok` (the presence pair, with a dot), `neutral` (hairline), `skill` (uppercase caption on the tint). A skill status chip is a separate tinted chip; it is not a `Pill` variant.                                                                                                                                               |
| `StatusLabel`                    | inline status text with an optional shape. The Skills screen's status and health chips are tinted pills; `StatusLabel` carries a status where a pill would be too heavy.                                                                                                                                                      |
| `ListRow`                        | name, optional inline description, optional meta line, status, trailing action. Grouped by hairlines or separated.                                                                                                                                                                                                            |
| `RowHighlight`                   | a container of `[data-highlight-row]` rows; one surface glides and fades using `motion.highlight`. Disabled rows are skipped.                                                                                                                                                                                                 |
| `PageHeader`                     | breadcrumb, title, description, local actions. Nothing reserved above it, no toolbar strip.                                                                                                                                                                                                                                   |
| `ProgressBar`                    | the one indeterminate indicator: a hairline accent rule that pulses on `indeterminate` during a scan or a write. Decorative — the caller's status text says what is happening, and reduced motion paints it still.                                                                                                            |
| `Notice`                         | inline banner, persistent unless its caller opts into a dismiss control; `warning` carries the drifted attention icon, `broken` the broken tint and triangle, `neutral` the info glyph.                                                                                                                                       |
| `EmptyState`                     | icon, title, one-sentence reason, one action. Zero always carries a reason.                                                                                                                                                                                                                                                   |
| `Dialog`                         | native `<dialog>`; an opaque raised sheet, a scrim, a footer hairline. Esc and the focus trap come free.                                                                                                                                                                                                                      |
| `Menu`, `MenuItem`               | popover elevation and width; a disabled item is muted, not hidden.                                                                                                                                                                                                                                                            |
| `Sidebar`                        | two widths, the app mark and wordmark, search, groups, footer. The open column's toggle rides the traffic-light row; collapsed, the restore control rides the page header or a screen's own header where a section has none ([ADR 0014](../adr/0014-shell-chrome-rail-header-drag.md)), and on Settings it leads the tab row. |
| `SidebarFooter`                  | freshness line plus one action. Open it is a full-width button; in the rail the text stays in the accessibility tree but leaves the picture and the action becomes a circular control.                                                                                                                                        |

`ScanFailureBanner` sits beside the `ui` set because it is shell-owned, not a generic `Notice`: it is the pinned whole-scan failure surface above the page header, flush with the window edge, and opted out of dragging. The shell mounts it from `AppState.lastScanOutcome`, so a failed pass keeps the last rows visible while the banner carries the one `Rescan` ([ADR 0014](../adr/0014-shell-chrome-rail-header-drag.md), audit F-07).

**Status chips:** a skill status is a tinted chip carrying its word and, for Drifted and Broken, the warning triangle; Managed and Detected carry a dot. The tints are `status-ok-tint`, `status-drifted-tint` and `status-broken-tint`, with Managed on neutral `canvas`. Installation presence keeps the `ok` pill. Status colours never decorate, and no chip relies on colour alone.

Icons, their sizes and the agent marks are [`icons.md`](icons.md)'s.

## Bans

Written as rules, not preferences:

- No decorative gradients. Fades and masks only.
- No webfonts and no remote assets. The app makes no network request of its own; its one outbound action is the menu handing the releases URL to the default browser.
- One accent. Status colours never decorate.
- No glass on glass, and no glass on content.
- No glow, no text shadow, no neon.
- No parallax, no bouncing, no scroll-jacking. Infinite animation only for indeterminate progress.
- No colour as the sole carrier of status.
- No emoji icons, no custom scrollbars, no per-view radii.
- No dark-only designs: every surface exists in both themes.
- No accent as a text colour — that is `accent-strong`'s job.

## Out of scope

Electron main-process chrome plumbing, domain components (skills, agents, install flows), command palette composition, motion choreography beyond the named durations, and a dark-only or light-only variant. Agent marks are assets: they keep their own colour and are never tokenised.

## Composition belongs to the screens

A screen document may decide composition, density within these scales, and which surface a control sits on. It may not introduce a colour, a type step, a radius, an elevation, a duration or a glass surface that is not here. If it needs one, the token file changes first, then this document's role for it, then the guide and the contrast pairs.

## Verifying a change

```sh
pnpm tokens   # after editing tokens.json
pnpm guide    # the rendered system, both themes, contrast live
pnpm check    # format, lint, typecheck, unit and packaged e2e
```

The guide measures the stylesheet it is painted with: a pair below its floor shows `Fail`, and every rendered text node is audited against its stacked background. The unit test measures the token file instead, so a value that fails a floor fails the build even when no screen renders it. The section prototypes remain disposable; the guide is the artifact.
