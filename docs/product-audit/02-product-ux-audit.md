# Agent Hub — Product and UX audit

> **Frozen 2026-11-30:** findings were recorded against commit `4dd1bb3`; line references are historical, so verify them against HEAD before relying on one.

**Date:** 2026-11-23
**Method:** read-only inspection of `docs/product/*`, `docs/design/*`, `GLOSSARY.md`, `src/renderer/src/**` and the relevant main-process modules. No file was modified, the packaged app was not launched, and no test suite was run.
**Labels:** **Fact**, **Inference**, **Hypothesis**, **Unknown**.

---

## 1. Executive summary

Agent Hub has nearly all MVP screens and main happy paths implemented, but it is **not yet scope-complete**. The strongest parts are the local-first inventory, per-agent installation detail, explicit write previews, backups and the MCP comparison. The highest-risk gaps are not missing screens: they are cases where the UI is incomplete or misleading about what a write will do or what actually happened.

The most important findings at source level:

1. **Install does not validate that the chosen folder is a usable skill** (F-01).
2. **Neutral-directory reader warnings use inconsistent data and can omit affected agents** (F-02).
3. **Restore previews and outcome copy do not cover all supported restore outcomes** (F-03, F-04).
4. **OpenCode flat-file skills can be browsed but not removed**, contrary to the scoped "remove any Installation" (F-06).
5. **First-run resource scanning finishes before the disclosure screen appears** (F-05).
6. **Whole-scan failure is not represented as user-visible state**, and can close a committed write sheet (F-07).

**Product and likely users**

- **Primary segment — high confidence:** macOS developers running multiple AI coding agents who need to understand and manage user-level skills, plugins and MCP configuration.
- **Secondary segment — medium confidence:** skill authors and advanced users who need provenance, drift detection, safe removal and cross-agent compatibility checks.
- **Not established:** casual users, team administrators, marketplace shoppers, or demand for online distribution.

**Review limitation.** No current screenshots were present under `test-results/screens/`, and the app was not launched. Visual and assistive-technology conclusions rest on implementation evidence only.

---

## 2. Capability inventory against `scope.md`

"Available" means the source implements the scoped path; it does not mean this audit verified it at runtime.

| Workflow / capability          | Status                                      | Evidence and qualification                                                                                                                                                                                                                                                                                                       |
| ------------------------------ | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First-run Setup                | **Partial**                                 | Four steps, Skip, selection, theme, scan progress and cancel, and zero-agent handling exist (`src/renderer/src/views/SetupView.vue:13-291`). However, the launch scan runs before disclosure (`src/main/composition.ts:68-71,163-166`), contrary to the documented sequence (`docs/product/scope.md:69-73`).                     |
| Dashboard                      | **Available**                               | Kind counts, availability, freshness, explicit zero-state notices, Broken/Drifted attention and per-kind unreadable/partial errors are implemented (`DashboardView.vue:43-118`, `derive/attention.ts:75-122`). Whole-scan failure reporting remains weak.                                                                        |
| Skills browse and find         | **Available**                               | Case-insensitive name/description filter, stable detail while filtering, frontmatter, files, installations, statuses, origins and shadowing are present (`SkillsView.vue:224-269`, `SkillDetailView.vue:38-182`).                                                                                                                |
| Install from a local directory | **Partial**                                 | One explicit target, native picker, preview, single-use plan, progress, backup and copy-from-existing-installation exist (`composables/useWriteFlow.ts:75-207`). Source validity is not checked before commit; overwrite, update, Git install and multi-target install are deliberately absent (`scope.md:40-41,81-87,136-143`). |
| Remove a skill installation    | **Partial**                                 | Managed and Detected directory installations have an explicit preview, path list, creator, readers, backup and destructive confirmation (`components/WriteSheet/WriteSheet.vue:20-96`). Flat-file removal is blocked and reader attribution has selection and availability edge cases.                                           |
| Plugins inventory              | **Available, read-only**                    | Agent groups, manifest name/version/description where supported, OpenCode summary detail, paths, Broken states and Reveal are present (`PluginsView.vue:19-126`, `derive/plugins.ts:83-103`). No writes and no enable/disable, as scoped.                                                                                        |
| MCP cross-agent comparison     | **Available, read-only, with boundaries**   | Normalised-name rows, per-agent presence and transport, Broken entries, per-agent snippets, Reveal and masked Copy as JSON are implemented (`McpView.vue:19-137`, `McpDetailView.vue:45-111`). Masking and copied JSON have important limits described below.                                                                    |
| Agents view                    | **Available, with unverified adapter risk** | Five agents, availability, selected state, counts, every source path and role, per-kind errors and Reveal are present (`AgentsView.vue:24-129`). Cursor's real read path remains explicitly unverified.                                                                                                                          |
| Settings and theme             | **Available**                               | Theme, rescan, reset-index confirmation, agent selection, About, setup rerun and diagnostics copy exist (`SettingsGeneralView.vue:12-164`, `SettingsAgentsView.vue:11-69`, `AboutView.vue:11-53`).                                                                                                                               |
| Backups and restore            | **Partial**                                 | Backup list, unusable manifests, retention count, confirmed deletion, restore preview and reversible restore are implemented (`BackupsView.vue:18-158`). Restore outcome copy and preview completeness are not correct for all supported cases.                                                                                  |
| Command palette                | **Missing**                                 | `skills-ux.md` specifies ⌘K, navigation commands and command execution (`docs/product/skills-ux.md:130-157`), but there is no palette implementation or ⌘K handler in `src/`; the Skills keyboard handler covers ⌘F, Escape, arrows and Return only (`SkillsView.vue:342-389`).                                                  |
| Cursor and Copilot writes      | **Missing deliberately**                    | Both adapters are read-only, matching the capability matrix (`scope.md:11-17`). The UI does not explain this limitation consistently.                                                                                                                                                                                            |
| Plugin and MCP writes          | **Missing deliberately**                    | Read-only by scope (`scope.md:45-53,144`).                                                                                                                                                                                                                                                                                       |

---

## 3. Priority findings

### F-01 — Install can commit input that is not a valid skill

**Severity:** High · **Confidence:** High · **Fact** for the missing validation, **Inference** for the resulting journey.

The workflow starts with "a local directory containing a `SKILL.md`" and ends with a Managed Installation (`scope.md:81-85`). `planInstall` checks that the source is a directory, collects its tree and hashes it, but never checks for `SKILL.md` or parses frontmatter (`src/main/write/plan.ts:189-224`). The picker only chooses a directory and adds no validation (`src/main/index.ts:66-80`). Claude and Codex scans subsequently mark a directory without `SKILL.md` as Broken (`adapters/skill-source.ts:505-520`); OpenCode treats it as an organisational folder rather than a skill (`:532-535`). The committed sheet statically states the resource "is now Managed" (`WriteSheet.vue:297-308`).

**Impact.** An empty folder, a folder with only a README, or target-invalid frontmatter can pass preview → backup → write. Depending on the target, the follow-up scan shows a Broken resource or no Installation at all, rather than the promised Managed Installation. The preview also uses the folder basename rather than validating the displayed frontmatter identity.

**Recommendation.** Validate the source during preview using the target agent's codec and rules. At minimum block a missing or unreadable `SKILL.md`; ideally surface target-specific frontmatter errors before any backup or write. Add fixtures for empty folders, missing manifests, malformed YAML, missing required fields, and folder-name versus frontmatter-name differences across all three writers.

**Validation needed.** Run the invalid-source matrix through the packaged UI and assert both the resulting filesystem state and the post-scan status.

---

### F-02 — Neutral-directory warnings are overinclusive on install and incomplete on remove

**Severity:** High · **Confidence:** High · **Fact**

Install previews call `readersOfFolder` (`src/main/write/preview.ts:133-139`), which iterates **every descriptor** without checking agent availability or selection (`src/main/write/readers.ts:90-109`). Remove and restore previews call `readersOf`, which only iterates installations in the current scan (`preview.ts:172-177,205-210`, `readers.ts:47-70`). The scan is explicitly scoped to selected agents (`composition.ts:148-153`). The UI promises that other named agents "will show up" for an install and describes deletion consequences for remove (`WriteSheet.vue:637-654`). Scope requires previews to disclose every agent reading a neutral directory (`scope.md:20`, `skills-ux.md:126-127`).

**Impact.**

- **Install:** an absent or deselected agent can be named as though it currently reads the folder and will immediately receive the skill.
- **Remove:** if a real compatibility reader is deselected in Settings, its Installation is absent from the scan, so it can disappear from the warning even though the agent still reads the same files. The confirm button may also change from `Remove anyway` to the less cautionary `Remove`.
- **Restore:** `otherReaders` is computed but the restore template never renders it (`WriteSheet.vue:98-176`).

For a product whose central promise is "never be surprised", incomplete shared-directory disclosure is a core trust issue.

**Recommendation.** Build one reader model for all three write types that is independent of the scan-selection filter, aware of actual agent and root availability, explicit about "available reader" versus "potential reader" where evidence is uncertain, and consistent across install, remove and restore. Add tests for deselected-but-installed readers, absent agents, shared paths, symlinked sources, and restore into a neutral directory.

---

### F-03 — Restore supports multiple outcomes, but the UI claims only "Managed again"

**Severity:** High · **Confidence:** High · **Fact**

Every committed restore renders "`<resource>` is Managed for `<agent>` again" (`WriteSheet.vue:259-263`). The Backups page also says restoring "returns the Installation to Managed" without qualification (`BackupsView.vue:18-21`). The executor explicitly supports restoring a Managed record, restoring Detected files when no record exists, and deleting the target for an absent-pre-state restore (`src/main/write/restore.ts:44-48,78-97`). Whether restore writes files or removes the target depends on the backup phase and target state (`write/backup.ts:518-524`). An integration test already proves that one supported restore case leaves **no Installation** (`test/integration/write-restore.test.ts:261-287`).

**Impact.** The UI can confirm "Managed again" after a restore that actually removed the Installation or restored it as Detected. This is especially damaging for the reversible-restore chain the product promotes.

**Recommendation.** Drive the outcome from the plan and the observed post-scan state: "Restored as Managed", "Restored as Detected", "Restored the previous absent state; the Installation was removed", "Files restored, but the follow-up scan failed". Expose backup phase and target-absence semantics in the preview rather than relying on the word "Restore".

---

### F-04 — Restore previews do not satisfy the full transparency promise

**Severity:** Medium · **Confidence:** High · **Fact**

Scope requires a restore preview of "every path that will be replaced" (`scope.md:101-105`). The sheet lists only recreated paths and paths whose content differs from the backup (`WriteSheet.vue:122-148`). The plan contains the complete entry list, including unchanged entries that the whole-tree replacement writes (`write/plan.ts:543-565`). Shared readers are present in the plan but not displayed.

**Impact.** A restore over a healthy, unchanged Installation can show no path-level detail even though the whole tree is replaced, and the user cannot see all agents affected by restoring into a shared folder.

**Recommendation.** Provide a complete, capped path manifest with categories such as create, replace, delete, and unchanged-but-rewritten, plus the reader warning. Keep the true count visible above any cap.

---

### F-05 — First-run disclosure happens after the resource scan

**Severity:** Medium · **Confidence:** High · **Fact**

Main deliberately performs the launch scan before the first state or window exists (`composition.ts:68-71,163-166`). Setup itself tells the user "Its first pass has already read them" (`SetupView.vue:48-52`). The product workflow says disclosure → agents → theme → scan (`scope.md:69-73`).

**Impact.** The first screen is retrospective disclosure rather than disclosure before access. Nothing leaves the Mac and no agent file is written, which limits the impact, but MCP configuration and other user-level resource files have already been read before the explanation is shown. A secondary mismatch: the persisted default selection contains all agent ids (`src/main/settings/store.ts:84-85`), while Setup disables unavailable agents' checkboxes (`SetupView.vue:148-153`), so unavailable agents can start checked and be impossible to deselect during Setup, contrary to the documented "all available pre-checked".

**Recommendation.** Choose and document one model: **disclosure-first** (perform only the minimum availability check needed to render Setup, then read resource files after the user proceeds or skips), or **retrospective disclosure** (amend the product workflow and stop presenting Setup as advance disclosure). Default selection to observed-available agents after the availability pass.

---

### F-06 — Flat-file removal is blocked despite the scoped removal contract

**Severity:** Medium · **Confidence:** High · **Fact**

Scope says "remove any Installation, Managed or Detected" (`scope.md:40,89-93`). The adapter architecture says flat skills are something Agent Hub "reads and removes" (`adapters.md:134-136`). The planner blocks every non-directory target with `target-not-directory` (`write/plan.ts:311-315`). The UI explains that flat-file removal "is not supported yet" (`derive/write-copy.ts:26-27`), and a unit test preserves this deferred behaviour (`test/unit/skills-remove.test.ts:440-468`).

**Impact.** OpenCode flat `.md` skills are discoverable and offer `Remove…`, but the resulting preview cannot complete the operation — a visible dead end in a scoped workflow.

**Recommendation.** Implement single-file backup, rename-aside, absence verification and restore, or explicitly narrow the scope and disable or hide the action with an upfront explanation.

---

### F-07 — Whole-scan failure is not represented as user-visible state

**Severity:** Medium · **Confidence:** High · **Fact** for implementation, **Inference** for frequency and impact.

A failed asynchronous scan is logged and followed by an unchanged-state push (`src/main/scan/run.ts:28-31,172-180`). `AppState` contains no scan-failure outcome (`src/shared/ipc/state.ts:79-90`). Settings reports failure to _start_ a scan, not failure of the pass afterwards (`SettingsGeneralView.vue:220-234`). A committed write sheet closes on any higher state revision, not specifically a newer successful scan (`composables/useWriteFlow.ts:167-177`).

**Impact.** The interface can return to stale counts and freshness without explaining that the latest pass failed. After a write, the success surface can disappear without the promised updated Installation or a useful "files changed, scan failed" message.

**Recommendation.** Add a durable `lastScanOutcome`/`lastScanError` to state, preserve the last good scan explicitly, and close committed sheets only on a newer successful scan generation. Otherwise show a persistent "write committed; inventory refresh failed" outcome with a Rescan action.

---

### F-08 — Cursor is unverified, and read-only capabilities are hard to discover

**Severity:** Medium · **Confidence:** High · **Fact** for verification and UI, **Hypothesis** for user confusion.

The release checklist states that Cursor's read path is unproven: no command confirms what Cursor loads, no user `mcp.json` was observed, and `skills-cursor` is vendor-managed (`docs/product/round-trip.md:146-148`). Cursor's compatibility precedence is described in source as a guess (`src/main/adapters/cursor/descriptor.ts:3-7`). Agents cards show availability, counts and paths but no verification or read/write capability matrix (`AgentsView.vue:18-22,43-61`). Install targets silently filter to writable agents (`derive/install.ts:32-35`), and Remove is silently hidden for read-only rows (`derive/remove.ts:12-15`).

**Impact.** Cursor can look like a fully verified peer of the other agents. Separately, users see Cursor and Copilot installations with no explanation of why those agents are absent from install targets or why their rows have no Remove action.

**Recommendation.** Verify Cursor's own loaded-skill list and a real `~/.cursor/mcp.json` before presenting its reads as confirmed; until then expose an "adapter unverified" state in Setup and Agents. Add a small capability matrix to Agents: skills read/write or read-only, plugins read-only, MCP read-only.

---

### F-09 — MCP masking is strong but deliberately incomplete, and copied JSON needs clearer intent

**Severity:** Medium · **Confidence:** High · **Fact** for behaviour, **Hypothesis** for likely misinterpretation.

**Strengths.** `env` and `headers` values are masked during main-process normalisation, before the index or the bridge (`src/main/adapters/mcp-normaliser.ts:20-22,110-115`). Clipboard output replaces masked values with `<hidden>` (`src/shared/mcp.ts:129-187`). The table avoids claiming endpoint identity or field-level equality.

**Limits.** The architecture discloses that credentials in `command`/`args` and in URLs are displayed, and that `envFile` contents are not read (`docs/architecture/mcp.md:126-143`). These boundaries are not explained beside the UI's broad `Copied — values masked` confirmation (`McpDetailView.vue:62-68`). Copy as JSON also exports the **normalised, masked view model**, including fields such as `transport` and `enablement`, not the agent's original configuration, so it should not be assumed to be paste-ready migration config (`src/shared/mcp.ts:158-187`).

**Recommendation.** Label the action "Copy masked JSON summary" or explain its normalised, non-importable purpose inline. Add a concise masking note: "Environment and header values are hidden; arguments and URLs are shown." If migration becomes a real job, design a separate per-agent export path. Report copy failure inline; currently only success produces feedback (`McpDetailView.vue:174-178`).

---

### F-10 — Smaller UX, design and recovery rough edges

| Item                                                      | Severity              | Detail                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backup retention copy overstates the cap                  | Low, **Fact**         | The header says "the newest 20 are kept" (`BackupsView.vue:11-13`), but journal-referenced and last-known-good backups are exempt and can leave more than 20 (`write/retention.ts:12-17,45-69`). Prefer "up to 20 prunable backups; safety exemptions apply". Similarly, `Restorable` is based only on a readable manifest (`shared/backups.ts:30-32`); "Manifest readable" would be more precise. |
| Attention identifies problems but does not guide recovery | Medium, **Inference** | Drifted rows intentionally have no problem message (`derive/attention.ts:44-45,99-101`), and attention links lead to detail rather than to a relevant backup. Add a drift explanation and a "Review restorable backups" deep link filtered by agent or path.                                                                                                                                       |
| Dashboard counts need clearer units                       | Low, **Inference**    | Cards count Installations across agents (`docs/product/dashboard-ux.md:37-40`) while Skills and MCP list unique normalised names, so "Skills" and "MCP servers" (`DashboardView.vue:51-54`) can differ from the next screen's row count. Prefer "Skill installations" and "MCP entries", or show unique-name counts alongside installation counts.                                                 |
| Secondary-button border diverges from the design rule     | Low, **Fact**         | The visual language requires control boundaries to use `border-control` (`docs/design/visual-language.md:52`), but the secondary variant uses decorative `border-border` (`components/ui/Button/variants.ts:25-29`). These buttons include Reveal and Rescan.                                                                                                                                      |
| Dialog and menu accessibility needs a real audit          | **Unknown**           | Positive signals: native controls, a global focus ring, reduced-motion handling (`src/renderer/public/base.css:35-48`); the write dialog sets initial focus and `aria-modal` (`WriteSheet.vue:10-18,450-457`). But there is no focus trap, no inert background and no focus restoration in the component. Whether this blocks keyboard or VoiceOver use needs runtime testing.                     |

---

## 4. Product strengths

- **Transparent inventory model.** Agents exposes actual source paths, native/compatibility roles, selected state, availability and per-source degradation rather than reducing failures to empty inventory.
- **Strong write mechanics.** Previews consume single-use plans; conflicts remove the execute action; removal defaults focus to Cancel; running writes cannot be dismissed; failures name the step and the retained backup.
- **Useful skill detail.** Per-agent status, shadowing, same-content hints, managed origin and date, files and verbatim frontmatter go well beyond a file browser.
- **Honest MCP comparison.** The name is explicitly a label, transport differences are visible, Broken entries stay inspectable, and enablement can be "not read" instead of a false Enabled.
- **Clear local-first differentiation.** No telemetry or updater surface, an offline CSP, local diagnostics, no remote assets.
- **Documented real-agent evidence.** The repository records install → agent confirmation → remove → restore for Claude Code, Codex and OpenCode (`docs/product/round-trip.md:123-144`) — documentary evidence, not a check re-run during this audit.
- **Measured release evidence.** `criteria-sweep.md` records launch, scan, filter, offline and reset-index measurements, with the two UI misses subsequently addressed (`docs/product/criteria-sweep.md:19-33,50-52`).

---

## 5. Facts, inferences, hypotheses, unknowns

**Facts**

- All scoped section routes are registered; `PENDING_ROUTE_PATHS` is empty (`routes.ts:10-32`).
- Three agents accept skill writes; Cursor and Copilot are read-only; plugins and MCP are read-only by scope and implementation.
- Single-target local-directory install, copy from an existing Installation, directory remove and backup restore are implemented.
- Git install, overwrite/update/rename and multi-target install are intentionally absent, not partially implemented.
- OpenCode flat-file skills are readable but their removal is blocked.
- Cursor's real read path is explicitly unverified in the release documentation.
- Backup restore can produce Managed, Detected or absent outcomes; the renderer's static copy does not reflect all three.
- MCP `env`/`headers` masking happens before data crosses the bridge; URL and argument credential masking is explicitly out of scope.

**Inferences**

- The highest current product risk is **trust in write outcomes**, not breadth of inventory.
- The missing update/overwrite path will make common iteration workflows end at a conflict sheet with only Cancel and Reveal.
- Multi-target install would reduce repetitive work, but implementing it before fixing reader attribution would amplify shared-directory mistakes.
- Status names such as Managed, Detected, Drifted, native and compat likely need contextual explanation for first-time users.
- The normalised MCP JSON is more useful for inspection than migration; its current label invites the wrong expectation.

**Hypotheses requiring research**

- Users frequently need bulk install across agents.
- Project-scope resources are a larger discovery gap than marketplace or Git distribution.
- Users expect Copy as JSON to produce reusable agent configuration.
- A restore call to action from Drifted attention rows would materially improve recovery success.
- The command palette is valuable enough to keep in the MVP specification rather than remove from it.

No user interviews, satisfaction scores, conversion data or demand estimates were available.

**Unknowns**

- Current visual quality, responsive behaviour and actual light/dark contrast in the packaged app.
- VoiceOver behaviour and complete keyboard containment for sheets and menus.
- Whether the current checkout passes `pnpm check`; it was not run.
- Cursor's actual skill and MCP loading behaviour, and Copilot's continued deprecated-format behaviour on current versions.
- Frequency of invalid install sources, flat-file skills, deselected readers and whole-scan failures in real usage.
- Whether users primarily want inspection, migration between agents, or ongoing lifecycle management.

---

## 6. Risks and limitations

1. **Source-only UX review.** The live application and screenshots were not inspected; visual polish cannot be judged responsibly from markup.
2. **Real-agent compatibility is time-sensitive.** Format drift is still an open risk, and Copilot's `servers` source has an expected upstream removal in February 2027 (`plan.md:38,270-271`).
3. **User-level-only inventory.** Project and repository resources are excluded (`scope.md:19`); some copy, notably "Every plugin each agent has on this Mac" (`PluginsView.vue:20-22`), can sound broader than that boundary.
4. **Offline is a strategic constraint.** Git install is not a small feature addition; it requires a network and privacy policy, credential handling, provenance and failure semantics.
5. **Secret masking is not comprehensive secret handling.** Arguments and URLs remain visible by design, and four-hex digests are only a comparison aid.
6. **Accessibility is unfinished.** Reduced motion and focus styling exist, but the full audit, app menu and global shortcuts are deferred (`scope.md:148`).
7. **Documentation drift.** The command palette is specified but unimplemented; flat removal is described as supported in the architecture but deferred in code; parts of the risk register remain open despite later release evidence.

---

## 7. Recommended next product investigations

### Before expanding the MVP

1. **Invalid-install matrix.** Reproduce missing-manifest, malformed and target-invalid sources through all three writers. Define the validation contract and the expected post-scan status before changing code.
2. **Neutral-reader decision table.** Cover available, unavailable, selected, deselected, shadowed and symlinked readers for install, remove and restore. Test both technical completeness and whether users understand the warning.
3. **Restore outcome matrix.** Exercise Managed, Detected, Broken, missing, absent-undo, unchanged and shared-directory restores. Verify preview paths, reader warnings, final copy and actual post-scan status together.
4. **First-run temporal test.** Instrument the first launch to establish exactly which files are read before each Setup step, then decide whether disclosure is consent-like or retrospective and align scope, copy and behaviour.
5. **Cursor and Copilot verification.** Confirm loaded skills and MCP entries with the agents themselves. Re-check Copilot's deprecated `servers` source and stop presenting unverified adapters as equally proven.
6. **Keyboard and VoiceOver pass.** Test dialog tab containment, focus restoration, menu behaviour, Skills list selection announcements, and both themes at minimum window size.
7. **Small usability study on status and recovery.** Ask multi-agent developers to interpret Managed/Detected/Drifted/Broken, recover a drifted skill, and explain a neutral-directory removal. Measure successful completion and wrong assumptions rather than satisfaction alone.

### Post-MVP opportunities

| Opportunity                             | User problem                                                                                | Expected outcome                                                                                                                      | Complexity | Confidence                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------ |
| Managed update, overwrite, reinstall    | Existing-name installs end at a hard conflict; iteration requires Finder or manual cleanup  | Preview old versus new content, back up the current state, replace atomically, keep reversibility; define drift-plus-update semantics | M–L        | **High** that it removes a concrete dead end; demand still needs validation          |
| Multi-target install                    | Repeating the same local install for several agents is slow                                 | One source, several explicit target plans, per-target conflicts, a combined reader and backup summary                                 | L          | **Medium**; valuable only after reader semantics are trustworthy                     |
| Flat-file lifecycle completion          | OpenCode flat skills can be seen but not removed                                            | Remove and restore single-file skills through the same safety model                                                                   | S–M        | **High**; MVP completion rather than expansion                                       |
| Opt-in project-scope inventory          | The user-level view misses resources in repositories                                        | Clearly separated user and project scopes, explicit project selection, no accidental whole-home traversal                             | L          | **Medium**; requires workflow research                                               |
| Valid per-agent MCP export, then writes | Masked normalised JSON is not a migration format; editing multiple config formats is manual | Export valid agent-specific configuration with explicit redaction, then consider previewed enable/config writes                       | L          | **Medium–Low**; start by validating migration demand                                 |
| Optional online or Git install          | Users must download a skill folder before installing it                                     | Ref and subdirectory support, private auth, provenance, safe network failures under an explicit online mode                           | L          | **Low until product strategy changes**; conflicts with the current offline criterion |
| Cross-kind and search improvements      | Larger inventories become harder to navigate                                                | Ranked cross-kind search and possibly command-palette integration                                                                     | S–M        | **Low until real scale and usage are known**                                         |
| Accessibility and macOS command polish  | Keyboard and assistive-technology behaviour is only partially specified and verified        | VoiceOver-tested dialogs, app menu, standard commands, optional global shortcuts                                                      | M          | **High product hygiene; user impact needs AT testing**                               |

**Recommended sequence.** First correct install validity, reader attribution, restore truthfulness and first-run behaviour; then complete flat removal and update/overwrite; only afterwards invest in multi-target install, project scope or online distribution.
