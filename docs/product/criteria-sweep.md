# Criteria sweep on a packaged build

The release gate's numbers (`plan.md`, M6): every `scope.md` acceptance criterion measured on the packaged app against the real home, with the misses turned into issues or, for #67, an amended criterion. Measured 2026-11-23 on a working tree based on `main` at `1811e3a`, with `scripts/sweep.mjs` as the harness.

Build paths and environment names below are shown under the product's current names; the sweep itself ran before the rename.

## What was measured

|           |                                                                                                                                                                                                                         |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build     | `pnpm build:dir`; packaged `dist/mac-arm64/Harnspace.app`, app version `0.0.0`, `isPackaged: true`                                                                                                                      |
| Home      | the real `/Users/maniac`, no `HARNSPACE_HOME`                                                                                                                                                                           |
| App data  | one throwaway `HARNSPACE_DATA_DIR` per part, so the developer's own index, settings and backups were never opened                                                                                                       |
| Harness   | `scripts/sweep.mjs` (`pnpm sweep`, or `node scripts/sweep.mjs --part <name>`); JSON reports land in `test-results/sweep/`, which is gitignored; the script exits non-zero on a miss, so a gate run cannot pass silently |
| Inventory | 5 agents available, 244 installations (61 skills, 17 plugins, 7 MCP entries in 6 named rows), 243 Detected + 1 Broken, 1 problem; the scan read 403 files from 20 sources and shadowed 11 installations                 |

The one problem is a Broken plugin: `~/.claude/plugins/store/.claude-plugin/plugin.json` is missing (`missing-manifest`). It is why the Dashboard's attention list contains a row even though no skill is Broken.

## Results

| Criterion                          | Budget                                     | Measured                                                                                                                                                                                                                                 | Verdict       |
| ---------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Launch, cold (derived row cleared) | ≤ 5 s                                      | 5 runs: p50 **578.7 ms**, max **585.1 ms**                                                                                                                                                                                               | pass          |
| Launch, warm                       | ≤ 2 s                                      | 10 runs: p50 **576.3 ms**, max **615.0 ms**                                                                                                                                                                                              | pass          |
| Scan, real home                    | ≤ 3 s                                      | 15 runs: **35–40 ms** (p50 37 ms); counters `filesRead: 403`, `sourcesRead: 20`, `installationsProduced: 244`, `shadowed: 11`                                                                                                            | pass          |
| Scan, 5,000 files                  | ≤ 3 s                                      | **148 ms**; counters `filesRead: 5000`, `installationsProduced: 1000`                                                                                                                                                                    | pass          |
| Scan, cancellation                 | a cancelled pass discards                  | 3 of 3 cancelled passes discarded; the pass settled **126–137 ms** after the cancel request, no import and no generation change                                                                                                          | pass          |
| Scan, UI block                     | never more than 100 ms                     | longest animation-frame gap during the 5,000-file on-demand scan and its 1,000-row re-render: **18.7 ms** (72 frames in 600 ms)                                                                                                          | pass          |
| Filter, real home                  | < 100 ms per keystroke                     | 8 queries over 55 rows: DOM update max **0.9 ms**, paint max **8.6 ms**; every row count matched the expected substring count                                                                                                            | pass          |
| Filter, 1,000 skills               | < 100 ms per keystroke                     | 8 queries over 1,000 rows: DOM update max **3.5 ms**, paint max **21.6 ms**; every row count matched                                                                                                                                     | pass          |
| Offline, full session              | no outbound connection observed            | 4.1 s across 9 routes, theme change, rescan and copy diagnostics: **0 remote resources, 0 remote script sources, 0 outbound sockets**; 40 `lsof` samples, and the 4 sockets observed were `127.0.0.1` listeners and their loopback peers | pass          |
| Keyboard, core paths               | reachable without a mouse                  | Setup Skip, Dashboard links, Settings and its theme/rescan/reset, Skills filter + ⌘F, arrow selection + Enter, install popover, installation menu, MCP drill-down all reachable. The Skills section itself is not.                       | **miss, #66** |
| States                             | every section's empty and error state seen | Empty: Dashboard, Skills, Plugins, MCP, Backups, Agents, Setup with no agents. Error: Agents ×3 (skills, plugins, MCP, each with Reveal), Plugins group-unreadable, MCP unreadable column, Skills incomplete. Dashboard has none.        | **miss, #68** |
| Index, `Settings → Reset index`    | loses nothing but rebuild time             | **93.2 ms**; 244 installations before and after; 243 Detected + 1 Broken unchanged; Setup, theme and selection kept                                                                                                                      | pass          |
| Index, delete `index.sqlite`       | same Installations, as Detected            | 244 installations return after Setup, though the next launch is a first run and settings go with the file; the Managed-to-Detected loss is `data.md`'s mechanism, with no Managed row on the real home                                   | pass          |

## How each number was taken

- **Launch.** Measured from process spawn to a Dashboard whose counts came from main (`dashboard-count-skill` numeric and `dashboard-count-mcp` numeric, both from the same first payload). This includes Playwright's attach, so it is an upper bound on the user-visible time. The scan number is the app's own logged `durationMs`, not a second stopwatch.
- **Cold vs warm.** Every launch after Setup scans: `composition.ts` runs the launch pass before the window exists. Cold also clears the derived `last_scan` row (the `DELETE` behind `Settings → Reset index`), which is the "cold while scanning" case; warm leaves it, so the pass imports over an existing result. The two are within 8 ms of each other because the scan is 37 ms and Electron boot plus window show is the rest.
- **Scan at 5,000 files.** A fixture home with 1,000 skills under `~/.agents/skills` (five files each) read through Codex, so the cap is exercised without touching the real home. The counters prove the files were read rather than skipped.
- **Cancellation.** On that same fixture: `scan.start()`, then `scan.cancel()` immediately, three times. A discarded pass is one whose stored generation did not advance; the settle time is how long `cancel()` took to resolve. The 37 ms real-home pass is too short to be a fair cancellation test.
- **UI block.** In the renderer, animation frames were timed across a 5,000-file on-demand scan and the state push that re-renders 1,000 rows. Main scans in its own process, so the frame gap is what "the UI is never blocked" means from the person's side.
- **Filter.** In the renderer: set the input, dispatch `input`, let Vue flush, then read the DOM. The DOM number is the per-keystroke result; paint is one `requestAnimationFrame` later. Each run's row count is compared with the expected case-insensitive substring count, so neither a "no change" nor a wrong result can pass as fast.
- **Offline.** `lsof -nP -a -p <app and helper pids> -i` sampled every 100 ms for the whole session (40 samples with a live pid), plus `performance.getEntriesByType('resource')` and `script[src]` in the renderer. The session visited every shipped route, changed the theme, ran a rescan and copied diagnostics. A 100 ms sample can miss a shorter connection; the structural proof is the absence of any updater or telemetry code and the CSP's `connect-src 'none'`, and this observation confirms it.
- **Keyboard.** Tab, arrow, Enter, Space, Escape and ⌘F only; focus was read from `document.activeElement` after each key. Where a long tab chain was skipped, the element had already been seen in that chain, and the sweep then activated it with a key.
- **States.** Two fixture homes: one empty (zero agents) and one with a readable skill, a readable MCP entry and an unreadable skills directory, plugin directory and `.claude.json` (`chmod 000`), so each section's error state had something to render beside.
- **Index.** `Reset index` from Settings, then `index.sqlite` (`-wal`, `-shm`) deleted. Snapshots carry installations, statuses, scan metadata, setup completion and settings, and are compared through the bridge's `app.state()`. The real home has no Managed record, so the Managed-to-Detected consequence of deleting the file is `data.md`'s documented mechanism, not an observed row.

## Misses and what they became

- **#66 — Skills is unreachable from the app's own navigation.** No screen renders the sidebar the design names; `/skills` has no link anywhere except a Dashboard attention row for a Broken/Drifted skill, and the real home's one Broken installation is a plugin. The keyboard criterion therefore fails at the first step of the skill workflows. Resolved by `29ca5a7`: the persistent navigation column now reaches every section, and the round-trip was re-walked through it on `76f9762`.
- **#67 — the Index criterion named the SQLite file, which also holds settings and Managed records.** Resolved by amending the criterion: `Reset index` loses only rebuild time, and deleting the file is the disclosed last resort that also loses settings and Managed status. The deletion row above judges that consequence, not a claim that the database is disposable.
- **#68 — Dashboard has no unreadable-kind error state.** `dashboard-ux.md` requires the error inside the card, naming the source and offering Reveal; the Dashboard renders neither. With an unreadable skills, plugins and MCP source it still says "Nothing needs attention" and shows `0`, so a person cannot tell "empty" from "could not read". Resolved after the sweep by `4c895c0`: each kind card now marks `Unreadable` or `Partial`, names the failed source and offers Reveal for it, while the count stays what the scan read.

## Reproducing

```sh
pnpm build:dir
node scripts/sweep.mjs --part all      # or: pnpm sweep
```

`--home <path>` measures a fixture instead of the real home. The sweep is a macOS release harness, not part of `pnpm check`: it drives the packaged app, samples `lsof`/`pgrep` and clears the throwaway index's derived row, and it never writes an agent directory. `pnpm check`'s Playwright suite stays the one automated end-to-end seam.
