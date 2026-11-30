# Agent Hub — Executive summary of the product audit

> **Frozen 2026-11-30:** findings were recorded against commit `4dd1bb3`; line references are historical, so verify them against HEAD before relying on one.

**Date of audit:** 2026-11-23
**Repository state:** working tree based on `main` at `1811e3a` (referenced by `docs/product/criteria-sweep.md`); packaged build at `76f9762` used for the round-trip.
**Method:** read-only repository inspection plus three parallel investigations (technical, product/UX, market), followed by strategic synthesis and roadmap planning. No source file, configuration file, test, dependency or existing document was modified.

Every important claim below is labelled **Fact** (verified in the repository or in a primary external source), **Inference** (reasoned from facts), **Hypothesis** (needs validation) or **Unknown**.

---

## 1. What the product is

**Agent Hub** is a macOS desktop application (Electron 45 + Vue 3.5 + better-sqlite3/Drizzle) that discovers, inspects and safely edits the resources AI coding agents read from disk: **skills** (`SKILL.md`), **plugins** (manifest bundles) and **MCP servers** (JSON/JSONC/TOML configuration). Five first-party adapters ship: Claude Code, Codex, OpenCode, Cursor and Copilot in VS Code. **[Fact]**

The product's declared principle is that **the filesystem is the source of truth**: Agent Hub observes it and, for a narrow set of operations, edits it (`GLOSSARY.md:1-4`). Discovery is user-level only — nothing outside the home directory is read and no repository is scanned (`docs/product/scope.md:19`). **[Fact]**

Capabilities are deliberately asymmetric (`docs/product/scope.md:9-17`, `src/main/adapters/registry.ts`): **[Fact]**

| Agent              | Skills                                     | Plugins   | MCP servers |
| ------------------ | ------------------------------------------ | --------- | ----------- |
| Claude Code        | read + write (`~/.claude/skills`)          | read-only | read-only   |
| Codex              | read + write (`~/.agents/skills`)          | read-only | read-only   |
| OpenCode           | read + write (`~/.config/opencode/skills`) | read-only | read-only   |
| Cursor             | read-only                                  | read-only | read-only   |
| Copilot in VS Code | read-only                                  | read-only | read-only   |

Seven workflows define the MVP: first run, find a skill, install a skill into one agent, remove a skill, compare MCP servers, restore a backup, change theme (`docs/product/scope.md:65-111`).

---

## 2. Maturity and current position

**Maturity: engineering-complete for the MVP contract; not release-ready; product surface behind its own engineering.** **[Inference]**

- **Engineering:** unusually disciplined. Nine normative architecture documents and thirteen ADRs are implemented at close to line-level fidelity, and several tests assert document-to-code equivalence (`csp.test.ts`, `database.test.ts`, `bridge-surface.test.ts`, `import-graph.test.ts`, `log-catalogue.test.ts`). No critical or high-severity correctness or security defect was found in the implemented code. **[Fact]**
- **Release readiness:** not there. `package.json` reports `"version": "0.0.0"`, `"private": true`, `"license": "UNLICENSED"`; `electron-builder.yml` sets `identity: null` with a comment that signing and notarisation are "out of scope for the MVP". There is no release pipeline and no update mechanism. **[Fact]**
- **Product surface:** the screens exist and the happy paths work, but the UI misstates several things the engine actually does — invalid installs are accepted, reader warnings are computed three different ways, and restore outcomes are hard-coded. These are not cosmetic defects; they contradict the product's only defensible claim. **[Fact]**

---

## 3. Strongest advantages

1. **A transactional, crash-recoverable write path.** `plan → journal → backup → sibling stage → atomic rename → read-back tree-hash verify → launch recovery`, tested with `kill -9` at every journal state via `AGENT_HUB_ABORT_AT` and a real child process (`src/main/write/*`, `test/integration/write-kill-harness.test.ts`, `docs/architecture/write-path.md:202-223`). No competitor examined in this audit evidences anything comparable: the closest is "backup before write". **[Fact for Agent Hub; Inference for the comparison]**
2. **A security posture above Electron norms.** Custom `app://` scheme with a real origin, header-only CSP with `connect-src 'none'`, strict-origin IPC guard, dual Zod validation in main and renderer, secrets masked during read before they cross the bridge, no telemetry and no crash reporter (`src/main/csp.ts`, `src/main/ipc/guard.ts`, `src/main/adapters/mcp-normaliser.ts`, ADR-0004, ADR-0005). **[Fact]**
3. **Honest multi-agent semantics.** The model explicitly represents that one directory can serve four agents, that a copy can be `Shadowed`, and that a `Reader` is a (agent, source) pair (`GLOSSARY.md:82-85,110-113`, `docs/architecture/adapters.md:88`). The vocabulary is ready for a UI that has not yet rendered it. **[Fact]**
4. **Performance headroom.** Memoised pure scan: 35–40 ms on the real home (403 files, 20 sources, 244 installations) and 148 ms on a 5,000-file fixture, against a 3 s budget; filter DOM update 0.9 ms real / 3.5 ms at 1,000 rows against a 100 ms budget (`docs/product/criteria-sweep.md:21-29`). **[Fact]**
5. **Test isolation as a mechanical rule.** The home root is injected once (`src/main/paths.ts`, ADR-0007); a lint rule and an import-graph test make any other `os.homedir()` call a failure, so no test can write into a real agent directory. **[Fact]**

---

## 4. Most important gaps

### 4.1 Trust-honesty defects in the shipped UI (release blockers)

| ID   | Severity | Gap                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-01 | High     | `planInstall` never checks that the chosen folder contains a valid `SKILL.md` or valid frontmatter for the target agent (`src/main/write/plan.ts:189-224`). An empty or arbitrary folder installs as "Managed" and then reads as `Broken` or disappears.                                                                                                                                                                                                   |
| F-02 | High     | Reader warnings use three different computations: install scans every descriptor statically including unavailable/deselected agents (`src/main/write/readers.ts:90-109`); remove/restore derive readers from the current scan and therefore omit deselected agents that still read the shared path (`src/main/write/readers.ts:47-70`); the restore preview never renders `otherReaders` (`src/renderer/src/components/WriteSheet/WriteSheet.vue:98-176`). |
| F-03 | High     | Every committed restore displays "`<resource>` is Managed for `<agent>` again" (`WriteSheet.vue:259-263`) although the engine also supports restoring a `Detected` tree and deleting the target for an absent-pre-state backup (`src/main/write/restore.ts:44-97`).                                                                                                                                                                                        |
| F-04 | Medium   | The restore preview lists only changed or recreated paths, omitting unchanged files that a whole-tree replacement nonetheless rewrites (`WriteSheet.vue:122-148`, `plan.ts:543-565`).                                                                                                                                                                                                                                                                      |
| F-05 | Medium   | The launch scan runs before the first state exists (`src/main/composition.ts:68-71,163-166`), so Setup discloses retrospectively ("Its first pass has already read them"). Unavailable agents can also start checked and disabled.                                                                                                                                                                                                                         |
| F-06 | Medium   | OpenCode flat-file skills are discovered and offered `Remove…`, but the planner blocks every non-directory target with `target-not-directory` (`plan.ts:311-315`), contradicting `scope.md:40` and `adapters.md:134-136`.                                                                                                                                                                                                                                  |
| F-07 | Medium   | A failed asynchronous scan is logged and followed by an unchanged-state push (`src/main/scan/run.ts:28-31,172-180`); `AppState` carries no scan-failure outcome, and a committed write sheet closes on any higher state revision.                                                                                                                                                                                                                          |

### 4.2 Engineering and operational gaps

- **F1 — Observability half-built.** Of 34 events in the closed catalogue (`docs/architecture/diagnostics.md:90-125`), 19 are implemented (`src/main/diagnostics/events.ts:38-74`). `write-step`, `write-committed`, `write-failed`, `journal-recovery`, `scan-problem`, `csp-violation` and `renderer-error` are missing; the `diagnostics:report` channel and its rate limiter are absent, and the renderer logs to `console` (`src/renderer/src/diagnostics/report.ts:19-26`). Under ADR-0005 the local log plus Copy diagnostics is the _only_ diagnosis path, so this is the most consequential engineering gap. **[Fact]**
- **F2 — Distribution skeleton.** Version `0.0.0`, unsigned/notarisation-free, no update path (`package.json:4-8`, `electron-builder.yml:29-33`). **[Fact]**
- **F3 — Payload corruption not quarantined.** `data.md` requires quarantine plus disclosure for an unparseable index; `openIndexDatabase` only detects `SQLITE_CORRUPT`/`SQLITE_NOTADB`, and the launch scan overwrites `last_scan` before any payload is read, so a schema-invalid payload self-heals silently (`src/main/db/database.ts:38-75`, `composition.ts:165`). **[Fact]**
- **F4 — Release criteria outside CI.** `pnpm check` runs format, lint, typecheck, unit and packaged e2e; the performance/offline/keyboard/states sweep (`scripts/sweep.mjs`) is manual only (`package.json:27`, `.github/workflows/check.yml:44`). **[Fact]**
- **Format drift.** Five external agents' formats are the product's chief risk. Because absence is silent by design (`adapters.md` rule 8), an upstream path change renders as zero items rather than an error. Cursor's read path is unverified; Copilot's `servers` format is deprecated with removal expected in February 2027; several adapter footnotes name _inferred_ locations (`adapters.md:235-247`, `docs/product/round-trip.md:146-148`). **[Fact]**

### 4.3 Market position

**The "local-first macOS GUI for agent resources" niche is crowded and no longer differentiates on local-first alone.** Seven native macOS apps were verified: **Zurek** (free, MIT, SwiftUI, ten clients), **Skill Cabinet** ($19 one-time, v1.8.0, eight agents, usage analytics, reader-aware uninstall), **Loadout** (free, MIT, SwiftUI, five config types, backup-before-write, live validation), **SkillDeck**, **Skills Manager** (44 agents), **MCP Orchestrator** (daemon gateway) and **Andy-usa/AgentHub** (embryonic, and a name collision). Distribution has consolidated around Vercel's `skills` CLI and skills.sh (79 agents, `skills-lock.json` v2 with SHA-256 `computedHash`), while IDE built-ins (VS Code Agent Customizations, Claude Code `/skills` + `/doctor`, Cursor Customize) keep raising the free floor. **[Fact — sources and access dates in `03-competitive-landscape.md`]**

What remains structurally unserved is **verifiable write integrity plus honest multi-agent semantics plus craft**. That intersection is Agent Hub's position, provided the product stops contradicting it. **[Inference]**

---

## 5. Strategic direction

**Positioning.** For developers running multiple coding agents on one Mac, Agent Hub is the offline skills, plugins and MCP manager that treats the filesystem as the source of truth and every write as a transaction — planned, backed up, atomically committed, read back and verified, and recoverable after even a `kill -9`. **[Inference]**

**Chosen approach (Option B out of four evaluated):** a coordinated **trust-core plus UI** track, with packaging as the release gate.

- The main-process contract fixes (F-01, F-02, F-03/F-04, F-06, F-07, F3, F1) produce truthful data.
- The renderer redesign renders that truth: a live commit ceremony ending in a `Verified` state, one reader model rendered in every preview, precedence and shadowing chains, computed outcomes, capability clarity at the affordance, recovery one click from every failure.
- Packaging last, because signing, notarisation, licensing and naming are decisions to make once the surface stops changing.

The two stated priorities — release readiness and the UI overhaul — are therefore **one initiative**, not two competing ones: the trust fixes are the redesign's content, and the redesign is the trust story's only delivery mechanism. **[Inference]**

**Rejected options:** harden in the old UI and redesign later (double work on `WriteSheet`, weakest first impression); ecosystem leapfrog into `skills.sh`/Git interop and more agents now (contradicts the confirmed sequencing, multiplies the drift treadmill); monetise at 1.0 (contradicts the open-source goal, zero installed base, and a paywalled notary is incoherent). **[Inference]**

---

## 6. Top roadmap initiatives

### Now — MVP readiness and v1.0 public launch

| ID  | Initiative                                                                                                                                                                                               | Complexity | Confidence |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------- |
| N1  | Predictably safe writes and restores: source validation as a blocking conflict, one reader model across install/remove/restore, computed outcomes, complete restore manifests, flat-file OpenCode remove | XL         | High       |
| N2  | Truthful setup, scan status and agent support: disclosure before the resource scan, correct unavailable-agent defaults, scan failure in `AppState`, Cursor verified or labelled unverified               | M          | High       |
| N3  | Recovery observability and database safety: `diagnostics:report` + rate limiter, the 15 missing events, `last_scan.payload` quarantine, a deterministic sweep subset in CI                               | L          | High       |
| N4  | Make trust visible: commit ceremony and `Verified` terminal state, recovery banner, reader fan-out, precedence/shadowing explorer                                                                        | XL         | High       |
| N5  | Clarify capabilities and polish interaction: capability matrix, MCP copy honesty, attention-to-backup deep links, count units, `⌘K` palette, focus trap, token unification, screenshots                  | L          | High       |
| N6  | Clear the open-source release gate: license, version, naming, signing/notarisation, release workflow, proof-heavy README                                                                                 | L          | Medium     |

### Next — lifecycle friction and ecosystem interop

| ID  | Initiative                                                                                                                  | Complexity | Confidence |
| --- | --------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------- |
| X1  | Safer skill updates, overwrite/reinstall and multi-target install, with protection for cloud-synced read-only zones         | L          | Medium     |
| X2  | `skills-lock.json` v2 interop (`computedHash` drift and provenance) under a narrowly scoped, user-visible network exception | L          | Medium     |

### Later — expansion and optionality

| ID  | Initiative                                                                       | Complexity | Confidence |
| --- | -------------------------------------------------------------------------------- | ---------- | ---------- |
| L1  | Git URL skill installs using the existing `origin.kind = 'git-url'` model        | XL         | Low        |
| L2  | Opt-in project-scope inventory                                                   | XL         | Low        |
| L3  | Native per-agent MCP export, then previewed and backed-up MCP writes             | XL         | Low        |
| L4  | Selective adapter expansion and monetisation experiments on additive layers only | XL         | Low        |

Full scope, dependencies and verification criteria: `04-strategy-and-roadmap.md`.

---

## 7. Key risks and assumptions

1. **Format drift is the structural risk, not competition.** Five adapters, a silent-absence failure mode, one unverified read path (Cursor) and one dated deprecation (Copilot `servers`, February 2027). Breadth multiplies the surface; verified depth hedges it. **[Fact]**
2. **The trust layer cannot be proven without observability.** Until F1 lands, neither users nor maintainers can see what a failed write did. **[Fact]**
3. **Two goal-versus-artifact contradictions must be resolved deliberately at the gate:** the goal says open source but the artifact is `UNLICENSED` and private; the goal says release-ready but signing is documented as out of scope. Both are decisions to reverse in the document and the config together. **[Fact]**
4. **A1 (Hypothesis):** multi-agent developers feel shared-directory and shadowing pain strongly enough that trust is a selection criterion, not hygiene. Unvalidated; competitors' reader-preview features hint at the problem without proving the intensity.
5. **A2 (Hypothesis):** visible verification increases trust rather than reading as noise. Test with early screenshots and issue-tracker sentiment.
6. **A3 (Hypothesis):** the portfolio audience values visible engineering depth over feature count. Strong inference, weak evidence.
7. **A5–A8 (owner decisions):** reversing the documented unsigned decision, choosing a license, deciding the naming collision, and choosing an update mechanism.
8. **Unknown:** real-world write-failure distribution outside fixture homes; stability of the `skills.sh` lockfile format; post-February-2027 Copilot semantics; usage demand for any of this at any price — permanently unknowable at the granularity competitors have, because telemetry is designed out (ADR-0005).

---

## 8. Repository limitations and missing context

- The repository does not contain user interviews, satisfaction data, adoption numbers, revenue, or delivery estimates, and none were invented here.
- No live application session was run for this audit; visual and assistive-technology conclusions rest on implementation evidence and the recorded criteria sweep, not fresh observation.
- `docs/product/criteria-sweep.md` and `docs/product/round-trip.md` are treated as documentary evidence recorded on 2026-11-23, not as checks re-run during this audit.
- The competitive research was constrained: the configured web-search API returned HTTP 403, discovery used DuckDuckGo HTML, and `developers.openai.com` blocked fetches. Confidence levels per source are recorded in `03-competitive-landscape.md`.
- `pnpm check` and `pnpm sweep` were not executed during this audit; the audit is read-only by design.

---

## 9. Deliverables in this directory

| File                          | Contents                                                                                                                                                                          |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `00-executive-summary.md`     | This document.                                                                                                                                                                    |
| `01-technical-audit.md`       | Architecture, security boundaries, scan engine, write pipeline, data layer, findings F1–F5 with file evidence, risks, next technical investigations.                              |
| `02-product-ux-audit.md`      | Scope-to-implementation mapping for the seven workflows, findings F-01–F-10, UX strengths, facts/inferences/hypotheses/unknowns, next product investigations.                     |
| `03-competitive-landscape.md` | Seven direct macOS competitors, indirect CLI tools, registries, native agent management, comparison matrix, positioning analysis, twenty-five sources with URLs and access dates. |
| `04-strategy-and-roadmap.md`  | Positioning, SWOT, UI redesign direction, strategic options A–D with trade-offs, anti-goals, Now/Next/Later roadmap with dependencies and verification criteria.                  |

**Confirmation:** no source code, configuration, dependency, test or existing documentation was modified, and no file was overwritten. All five documents in this directory are new.
