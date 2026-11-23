# Agent Hub — Strategy and roadmap

**Date:** 2026-11-23
**Inputs:** `01-technical-audit.md`, `02-product-ux-audit.md`, `03-competitive-landscape.md`, plus `GLOSSARY.md`, `docs/architecture/write-path.md`, `docs/architecture/diagnostics.md`, `docs/design/visual-language.md`, `package.json`, `electron-builder.yml`.
**Labels:** **Fact**, **Inference**, **Hypothesis**, **Unknown**.

---

## 0. Confirmed goals and constraints

| Goal                            | Stated by the owner                                                                                          | Consequence for this document                                                                                             |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Distribution and business model | Open-source tool for portfolio and community now; monetisation possible later                                | Licence and packaging are release blockers; the trust core stays free; revenue, if any, rides additive convenience layers |
| Offline policy                  | 100% offline today; may be relaxed later for `skills.sh` integration or other features that need the network | v1.0 keeps `connect-src 'none'`; any future network access is a narrow, user-visible, separately designed exception       |
| Immediate priorities            | Bring the MVP to release readiness and overhaul the UI                                                       | These are treated as one coordinated track, not two                                                                       |

---

## 1. Positioning statement

> For developers running multiple coding agents on one Mac, **Agent Hub is the offline skills, plugins and MCP manager that treats the filesystem as the source of truth and every write as a transaction** — planned, backed up, atomically committed, read back and verified, and recoverable after even a `kill -9`. Where Zurek competes on breadth and a marketplace, Skill Cabinet on paid convenience, and Loadout on config-type coverage, Agent Hub competes on _correctness and honesty in a shared, symlinked, shadowed filesystem_, expressed through a crafted, quiet, instrument-grade macOS interface.

**Why this and not something else.** The generic proposition ("manage skills across agents") is commoditised: seven verified macOS GUIs, most free, three of them polished SwiftUI natives, plus IDE built-ins absorbing the basics. Breadth (44 agents), marketplaces (Zurek; skills.sh as the standard) and price (free MIT competitors) are unwinnable lanes for a solo or small-team project. What is structurally scarce is **write safety plus epistemic honesty**, and Agent Hub has already built the engineering for it and then hidden it. **[Inference]**

**Portfolio and community fit.** The story a serious engineer tells is "a desktop app whose write path is transactional and tested with `SIGKILL` at every journal state, whose UI never states more than it verified, and whose architecture documents are publishable." That is portfolio-optimal, community-credible (free, offline, no telemetry, disciplined docs) and monetisation-preserving (the trust layer is never the paid tier). **[Inference]**

---

## 2. Strategic diagnosis

1. **The moat exists but is dark.** The write path (`plan → journal → backup → sibling stage → atomic rename → tree-hash verify → launch recovery`, with `AGENT_HUB_ABORT_AT` `SIGKILL` tests at every journal state — `write-path.md:202-223`) is materially ahead of anything evidenced in the competitive set; the nearest competitor behaviour is Loadout's backup-before-write, which is one fifth of the pipeline and has no recovery story. But a moat users cannot see or feel is a research project, not a product advantage. Three findings prove the invisibility: F1 (the events that would narrate writes are specified but unimplemented), F-03 (the restore copy can state a falsehood), and the fact that none of the strongest engineering facts appear anywhere in the UI. **[Fact/Inference]**
2. **The MVP's trust bugs are existential rather than cosmetic, because they sit on the only defensible axis.** F-01 (a folder without a valid `SKILL.md` installs as "Managed", then reads as Broken) makes the trust claim itself false. In an inventory editor these would be annoyances; in a notary they are disqualifying. **[Inference]**
3. **The market punishes undifferentiated entries.** Shipping as "another manager, five agents, Electron" is dead on arrival regardless of engineering quality. The lanes already taken are breadth, marketplace, paid feature richness and config-type coverage. The untaken lane is **verifiable write integrity, honest multi-agent semantics, and craft**. **[Inference]**
4. **The architecture documents are an unpriced strategic asset.** Closed event catalogue, "tests this document requires" lists, and epistemic discipline ("no observation is not evidence of absence", `GLOSSARY.md:11-14`) read like a database engine's design docs. For a portfolio and community product, publishing them _is_ marketing to the audience that matters. No competitor examined has anything comparable. **[Inference]**
5. **Two goal-versus-artifact contradictions must be resolved deliberately.** The goal says open source but `package.json` says `"private": true`, `"license": "UNLICENSED"`. The goal says release-ready but `electron-builder.yml:31-33` records signing and notarisation as "out of scope for the MVP" by decision. Both are decisions to reverse in the document and the config together — cheap now, reputationally expensive if shipped wrong. **[Fact]**
6. **The biggest structural risk is a maintenance treadmill.** Five adapters, a silent-absence failure mode (upstream drift looks like zero items), one unverified read path (Cursor) and one dated deprecation (Copilot `servers`, February 2027). Breadth multiplies the surface; verified depth hedges it. **[Fact]**

---

## 3. SWOT

**Strengths — reinforce**

- Crash-safe write pipeline with journaled states, atomic rename commit, read-back verification and launch recovery, `kill -9` tested at every journal state. No competitor examined evidences anything comparable.
- Security architecture beyond category norms: three-process isolation, header CSP with `connect-src 'none'`, strict-origin IPC guard, dual Zod schemas, secrets masked at read plus structural log redaction, no telemetry by design (ADR-0005).
- Performance headroom: pure memoised scan at 35–40 ms on the real home and 148 ms at 5,000 files; filter at 0.9–3.5 ms.
- A precise domain vocabulary (`Installation` versus `Skill`, `Reader`, `Shadowed`, `Journal` versus `Log`) the UI can render as-is.
- Conceptual pre-alignment with the ecosystem standard: `WritePlan.origin { kind: 'local-path' | 'git-url' }` and tree hashes map naturally onto `skills-lock.json` v2's SHA-256 `computedHash`.
- Normative architecture documents and fixture-home test discipline as credibility assets.

**Weaknesses — fix before anything ships**

- Trust-honesty defects in the UI layer (F-01 to F-07).
- Observability incomplete (F1): roughly fifteen of thirty-four events missing, no renderer reporting channel. The product cannot currently _prove_ its own safety story.
- Distribution skeleton (F2) and a manual-only release-criteria sweep (F4).
- Index payload corruption not quarantined (F3).
- Technology-perception gap: Electron in a field where the three strongest competitors are SwiftUI natives, so "craft" must be earned through deliberate design; the current token drift signals a design system not yet disciplined.
- Not yet actually open source despite the goal.
- Five agents versus Zurek's ten and Skills Manager's 44; no `skills.sh` or Git origin support yet.

**Opportunities — differentiating, evidence-backed**

- **Own honest multi-agent semantics:** make reader fan-out consistent and visible, and surface `Shadowed`/precedence chains — a glossary term no competitor exploits. "Missing somewhere" (Skill Cabinet) is absence detection; precedence explanation is a different, harder, unserved problem.
- **The visible transaction:** render journal states as a live write ceremony ending in `Verified`, and surface launch `journal-recovery` as "an interrupted write was automatically restored" — a sentence no competitor can truthfully display. This fills F1 and becomes the flagship UI feature in one motion.
- **Publish the proof:** a README and docs section on the five write principles and the `SIGKILL` test list; a "verified against agent x.y" adapter matrix that turns the drift treadmill into a trust signal.
- **Post-1.0, sanctioned:** `skills.sh` lockfile interop as "the offline flight deck for skills.sh", plus Git URL installs, both reserved by the confirmed constraints and both fitting the existing origin and hash model.
- **Monetisation optionality preserved for free:** keep the trust core open forever; any future revenue rides the online convenience layer.

**Threats — monitor and hedge**

- IDE built-ins absorbing single-agent management, which raises the floor and makes single-agent convenience worthless.
- Zurek as the strong free default; Skill Cabinet's $19 as a category price anchor (evidence of pricing, not of demand).
- skills.sh possibly blessing or building a GUI (SkillDeck is already lockfile-aligned) — interop-first, never registry-rival.
- Format drift, the Cursor unverified path, and the Copilot `servers` removal in February 2027.
- The name collision with Andy-usa/AgentHub, plus the generic weakness of "Agent Hub" for discoverability.
- Solo-maintainer bus factor on a five-adapter drift treadmill.

---

## 4. Parity gaps versus differentiating opportunities

Parity work makes the product _credible_ in its category; differentiation makes it _chosen_. They are funded from the same scarce budget and must not be confused.

| Dimension                      | Parity needed (credibility)                                                                                                                                                                                           | Differentiation (choice)                                                                                                                                                                                                              | Traced to                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Install validity               | Live `SKILL.md` and frontmatter validation before commit (Loadout has live validation) — for Agent Hub this is the fix for its own F-01 trust bug and belongs in the plan as a blocking conflict (`write-path.md:69`) | Plan-level validation integrated into the _preview_, so the UI tells the user before anything touches disk, in the same honesty language as everything else                                                                           | F-01; Loadout; `write-path.md:69`                        |
| Uninstall safety               | Reader preview at remove (Skill Cabinet shows readers on Trash uninstall)                                                                                                                                             | **Fan-out at every operation** — install, remove _and_ restore — computed one way, journaled, including deselected agents that still read the shared path; symlink semantics narrated ("the referent survives")                       | F-02, F-03/F-04; Skill Cabinet; `write-path.md:70,108`   |
| Backup and undo                | Backup before write (Loadout)                                                                                                                                                                                         | The full triad: journal, atomic rename, verification, and **crash recovery surfaced as a calm sentence**, plus complete honest previews including unchanged-but-overwritten files                                                     | F-03/F-04; Technical audit; `write-path.md:171-185`      |
| Frontmatter and status clarity | Per-skill agent icons (Skill Cabinet), config-type coverage (Loadout)                                                                                                                                                 | **Precedence and `Shadowed` chains**, plus the capability matrix stated in the affordances in the glossary's exact words, and unknown-versus-unavailable rendered honestly (Setup currently violates the glossary's epistemics, F-05) | F-09, F-10; `GLOSSARY.md:11-14,110-113`                  |
| macOS power-user feel          | ⌘K palette (already specified, unimplemented), focus trap, one border token, honest disabled-state copy                                                                                                               | **Instrument-grade aesthetic:** the app looks like something that verifies filesystems — quiet, precise, data-forward; the commit ceremony as the signature interaction                                                               | F-10; `skills-ux.md`; craft gap versus the SwiftUI field |
| Recovery                       | A Backups surface (every competitor has some undo)                                                                                                                                                                    | Attention items deep-linked to their journal or backup row; restore previews that show exactly what returns, per agent, with real outcomes                                                                                            | F-09/F-10; F-03/F-04                                     |
| Observability                  | A diagnostics story at all (most competitors lack one)                                                                                                                                                                | `Copy diagnostics` snapshot plus the local log as the _community support channel_: "paste your snapshot" replaces the telemetry the project has sworn off                                                                             | F1; ADR-0005                                             |

Deliberately **not** adopted from competitors (reasoning in §8): usage mining, AI merge, disable-by-move, a marketplace, agent-count racing.

---

## 5. UI redesign — strategic direction

### 5.1 Functional obligations

**Principle: the redesign's content is the product's honesty.**

1. **The commit ceremony.** Every write renders its journal states live: _Planning → Backing up → Staging → Committing → Verifying → Verified_. The terminal badge is "Verified", not "Done", because the read-back hash check is the signature and must be the last thing the user sees. The same event stream implements F1's missing `write-step`/`write-committed`/`write-failed` catalogue entries — one implementation, two payoffs (the log and the UI). Launch-time `journal-recovery` becomes a calm, first-class notice: "An interrupted write was found; the previous state was restored automatically."
2. **One reader model, rendered everywhere.** A single readers-of-path resolution feeds install, remove and restore previews, the journal, and per-agent outcome rows. Deselected-but-reading agents appear, because the files do not care about Setup checkboxes. Symlink cases are narrated per `write-path.md:70,108`.
3. **Outcomes computed, never templated.** Restore and every write report what actually happened per agent — Managed again, Detected, removed — replacing the static "is Managed again" copy. Previews are complete: unchanged files that a tree replacement overwrites are named.
4. **Precedence and shadowing as a first-class view.** A skill expands into its per-agent chain: which source loads, which copies are `Shadowed` and why. This operationalises an existing glossary term no competitor surfaces and converts the silent-absence operational risk into user-visible explanation.
5. **The model made visible.** Master-detail where a skill is one row with per-agent installation badges (the glossary's summary-versus-fact split), resolving the "Skills versus Skill installations" count confusion. Read-only capabilities explained at the affordance. MCP `Copy as JSON` honest about what it copies.
6. **Recovery is one click from every failure.** Attention items link directly to their Backups or journal row; failed and `unresolved` writes surface exactly as `write-path.md:185` promises.
7. **First run as a designed moment.** Disclosure before the first scan: "Agent Hub reads these directories. It writes only where you approve." Unknown and unavailable agents rendered per the glossary's epistemics.

Plus the specified-but-unimplemented craft items: the ⌘K command palette, keyboard focus trapping in sheets, one border token, honest disabled states.

### 5.2 Aesthetic direction

**"Instrument, not dashboard."** The personality is a precision instrument for a shared filesystem: restrained, quiet, data-forward — monochrome plus one accent, SF-typographic hierarchy tuned to macOS, vibrancy and native chrome patterns (toolbar, source list, sheets) used honestly, motion only to explain state. What to avoid is as strategic as what to adopt: generic SaaS dashboard layout, web-app chrome inside a desktop frame, gradient-heavy "AI product" aesthetics. In a field of SwiftUI natives, an Electron app that looks templated concedes the craft argument before the write path ever speaks.

The existing token pipeline (`scripts/build-tokens.mjs`) and the `screens` script make a token-disciplined system and its portfolio evidence cheap to maintain. The bar: **a stranger's screenshot of a write sheet should make the transaction legible with no explanation** — plan, readers, backup, verify, in that order.

---

## 6. Strategic options and trade-offs

### Option A — Sequential: harden in the old UI, ship 1.0, redesign later

- **Benefits:** smallest concurrent risk; the earliest "release"; each fix verifiable against a stable surface.
- **Costs:** double UI work — F-02, F-03/F-04 and F-07 all live in `WriteSheet.vue`, which the redesign replaces; the trust fixes get no visible payoff; the first public artifact is the weakest one.
- **Risks:** first impressions against SwiftUI natives with a dated surface; the community's memory anchors on 1.0.
- **Verdict: rejected.** It severs the coupling that makes both efforts cheap.

### Option B — Coordinated trust-core plus UI track, packaging as the release gate _(recommended)_

- **Shape:** (1) main-process behaviour contracts first or in parallel — F-01 plan validation as a blocking conflict, a unified reader model, computed outcomes and complete previews, flat-file remove, scan-failure state, `last_scan` quarantine, the diagnostics channel and missing events; (2) the renderer rebuilt as their visible expression; (3) the release gate last — version, licence, signing and notarisation (reversing the documented decision), a GitHub release pipeline, the sweep in CI, the naming decision.
- **Benefits:** one design of the sheets that both tells and shows the truth; one event stream feeding log and UI; the redesign is narrative and therefore portfolio-defensible; packaging last avoids signing and auto-update churn while the surface churns; the normative documents already pin the contracts.
- **Costs and risks:** later 1.0 than option A; bigger blast radius; a redesign can drift into polish without substance. Mitigations: the documents' "tests this document requires" lists keep behaviour pinned, the sweep keeps release criteria honest, and the ceremony, fan-out and precedence features force substance.
- **Counterargument and response:** "ship something now for feedback." The market already has seven managers, so an undifferentiated early build buys noise rather than signal; with telemetry designed out, feedback is qualitative and favours one strong, memorable build anyway.
- **Verdict: recommended.**

### Option C — Ecosystem leapfrog: `skills.sh`/Git interop plus more agents now

- **Benefits:** rides the de-facto standard's momentum; immediately visible to the skills.sh community.
- **Costs and risks:** contradicts the confirmed sequencing (online relaxations are explicitly future); breadth amplifies the drift treadmill — adding adapters onto unverified codecs is how silent absence becomes false dashboards; it is parity-chasing in the most crowded dimension; it starves the trust fixes; it forces a CSP relaxation and a network-audit surface now.
- **Verdict: rejected for now; designated as the first sanctioned post-1.0 integration phase.**

### Option D — Monetise at 1.0 (paid binary, the $19 Skill Cabinet model)

- **Benefits:** the earliest revenue optionality; a category price anchor exists.
- **Costs and risks:** contradicts the confirmed open-source goal; zero installed base to convert; seven free alternatives including two polished OSS; damages the community growth that is the 2026 goal; Skill Cabinet's price is evidence of _pricing_, not of demand.
- **Verdict: rejected.** Optionality is preserved more cheaply: open source now, future revenue only through additive online convenience, never by closing or gating what was open. **The trust layer is never paywalled** — a paid notary is a positioning self-contradiction. Note for the owner: future relicensing or dual licensing requires contributor agreements, so decide the stance before accepting outside contributions, not after.

---

## 7. Opportunity portfolio

**Core — trust correctness, release blockers**

1. F-01: install-source validation (`SKILL.md` plus target-agent frontmatter) as a **blocking plan conflict**, extending the conflicts list in `write-path.md:69`.
2. F-02: one reader resolution across plan, preview, journal and restore, including deselected agents; F-03 and F-04: computed outcomes and complete restore previews.
3. F-06: flat-file OpenCode skill removal per `scope.md`; F-07: scan failure in `AppState`, with the write sheet closed only by a _successful_ follow-up scan.
4. F3: `quarantineIndex` plus user notice for a schema-invalid `last_scan`; F1: the `diagnostics:report` channel, the rate limiter and the missing events (the closed catalogue is already the spec).
5. Operational: verify the Cursor read path before 1.0; calendar the Copilot `servers` migration (February 2027).

**UX — the visible redesign**

6. Commit ceremony, `Verified` badge and recovery notice; reader fan-out rendering; precedence and `Shadowed` chains; skill-to-installation master-detail; capability clarity at affordances; MCP copy honesty; attention-to-Backups deep links; Setup before the first scan with glossary-true availability states; ⌘K palette; focus trap; token unification; instrument-grade aesthetic on the existing token pipeline.

**Differentiation — credibility marketing, cheap and high-leverage**

7. Publish the proof: a README section on the five write principles and the `SIGKILL` test list; a "verified against agent x.y" adapter matrix; the architecture documents themselves as portfolio artifacts; a screenshot set from the `screens` script.

**Ecosystem — post-1.0, sanctioned online relaxations only**

8. `skills.sh` / Vercel `skills` CLI interop: _read and respect_ `skills-lock.json` v2 (SHA-256 `computedHash`), never invent a competing lockfile; position as the offline flight deck for skills.sh.
9. Git URL installs through the existing `origin { kind: 'git-url' }` model.
10. Naming decision at the release gate (lean: a distinctive name — the last cheap moment before signing, Homebrew and links).

**Technical enablers — release gate**

11. F2: real version, a chosen licence, signing and notarisation (an explicit reversal of the documented decision, done as a document-level change), a GitHub release pipeline, an update strategy; F4: the sweep wired into CI.

---

## 8. What we are not doing (anti-goals)

| Deferred or rejected                                       | Rationale                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A marketplace, registry or skill browser**               | Zurek and skills.sh own distribution; it requires online infrastructure and curation that contradict the offline-first identity and solo-maintainer scale. Interop later, rivalry never.                                                                    |
| **Competing on raw agent count**                           | Skills Manager's 44 agents is the ceiling of a dimension nobody wins; every unverified adapter is a lie waiting to render as zero items, and the Cursor finding is the proof.                                                                               |
| **Usage mining from agent session logs**                   | It reads users' session content, contradicting both the disclosure posture and the diagnostics discipline of never reading file contents, for an unproven demand signal. The project designed out telemetry; mining sessions is telemetry with extra steps. |
| **AI merge or AI suggestions**                             | An unverifiable suggestion engine is antithetical to a product whose claim is verification, and it breaks offline.                                                                                                                                          |
| **Cloud sync, accounts or a backend**                      | It kills the identity; the monetisation bait it serves is better delivered by `skills.sh` interop.                                                                                                                                                          |
| **Windows or Linux now**                                   | The portfolio goal is macOS craft; the competitors are macOS; a filesystem app's verification burden (path semantics, TCC) doubles per platform.                                                                                                            |
| **Project-level repo generation**                          | Rulesync (1.6k stars) and Ruler (3k stars) own it, and it is a different problem.                                                                                                                                                                           |
| **An MCP gateway or daemon**                               | MCP Orchestrator's territory; Agent Hub is an inventory and notary, not a runtime.                                                                                                                                                                          |
| **A paid tier, or paywalled trust features**               | Zero installed base, contradicts the goals, damages community growth; a paywalled notary is incoherent.                                                                                                                                                     |
| **Telemetry "to measure demand"**                          | ADR-0005 is identity, not oversight. Demand evidence comes from qualitative channels. The honest consequence: the project will have worse demand data than competitors and must accept it.                                                                  |
| **Broad online access in v1.0**                            | Conflicts with the explicit offline release policy. Only the stated interop and Git URL paths are candidates for narrowly scoped relaxation.                                                                                                                |
| **Git URL installs, project scope and MCP writes in v1.0** | Each needs network policy, repository trust, format preservation or secret handling decisions; all are Later.                                                                                                                                               |
| **Writing to cloud-synced read-only zones**                | `~/.claude/skills/synced/` is overwritten by the agent; any behaviour there needs explicit discovery and safety design.                                                                                                                                     |
| **Reversing documented deferrals mid-redesign**            | Log viewer, retention UI and project-scope scans are scope creep wearing a feature costume.                                                                                                                                                                 |

---

## 9. Now / Next / Later roadmap

Priorities are qualitative. No reach or effort data supports a defensible RICE score, and no calendar dates are given.

### Now — MVP readiness and v1.0 public launch

#### N1. Make resource writes and restores predictably safe

- **Problem and opportunity:** plans can miss invalid skill sources; neutral-directory readers are not handled consistently across install, remove and restore; restore outcomes and preview manifests can mislead; OpenCode single-file skills are incompletely handled. Trace: F-01, F-02, F-03, F-04, F-06.
- **Scope:** validate `SKILL.md` and target-agent frontmatter before backup or write; unify `otherReaders` handling; compute restore outcomes; show all overwritten paths including unchanged files; support `<id>.md` OpenCode removal and restore.
- **Rationale:** verifiable write integrity is the product's clearest differentiation from alternatives competing on breadth or marketplaces.
- **Priority and confidence:** High / High. **Complexity:** XL — spans planning, readers, restore semantics, adapters and write-path tests.
- **Dependencies:** none; foundational for N4 and N7.
- **Verification:** invalid sources fail in the plan before any backup; reader fan-out tests are independent of scan filters; restore previews enumerate every affected path and show computed outcomes; OpenCode single-file removal and restore pass end to end.
- **Validation:** fixture-based tests per target agent and per reader combination; manual inspection of previews for managed, detected, absent and shared cases.

#### N2. Make setup, scan status and agent support truthful

- **Problem and opportunity:** setup can scan before availability disclosure; unavailable agents can be selected by default; whole-scan failures are not surfaced; a write sheet may close on a newer but unsuccessful scan; Cursor read support needs verification. Trace: F-05, F-07, F-08.
- **Scope:** check availability before the full scan; correct unavailable-agent defaults; represent scan failures in `AppState`; close committed write sheets only after a newer successful scan; verify Cursor's read path or mark it unverified; check the Copilot `servers` deprecation handling against the February 2027 notice.
- **Rationale:** trust depends on honest system state as much as on safe writes.
- **Priority and confidence:** High / High for setup and scan truth; **Medium** confidence on Cursor and Copilot specifics until verified. **Complexity:** M.
- **Dependencies:** none; supports N4 and N5.
- **Verification:** first-run disclosure precedes the resource scan; unavailable agents are not preselected; failed scans stay visible and do not trigger success-based auto-close; Cursor is either verified with a reproducible test or explicitly labelled unverified.

#### N3. Complete recovery observability and database safety

- **Problem and opportunity:** diagnostic reporting is stubbed or incomplete, key operational events are missing, and stored scan payloads are not validated before launch. Trace: F1, F3, F4.
- **Scope:** wire the diagnostics IPC channel and rate limiter, replace the renderer console stub, emit the missing write, scan, recovery, CSP and renderer events, validate `last_scan.payload`, quarantine corrupt payloads with disclosure, and add a deterministic subset of the sweep to CI.
- **Rationale:** better diagnosis shortens recovery from trust-breaking failures and supports the proof-heavy open-source positioning.
- **Priority and confidence:** High / High for diagnostics and payload integrity; **Medium** on which sweep checks are stable enough for CI. **Complexity:** L.
- **Dependencies:** N1's write-step and recovery semantics inform event design; can proceed alongside N1 and N2.
- **Verification:** required event paths are covered by tests; the renderer reports through the approved channel and limiter; corrupt payloads are quarantined and disclosed without blocking a safe launch; the chosen sweep checks pass consistently in CI.

#### N4. Make trust visible in the product

- **Problem and opportunity:** transaction safety, reader fan-out and precedence are difficult to see; users may not know which copy wins, why another is shadowed, or what a write will do. Trace: approved strategy; F-02, F-03, F-04 inform the preview and restore presentation.
- **Scope:** live journal steps in the write sheet, a clear **Verified (SHA-256 tree hash)** terminal state, a launch-time recovery banner, per-agent source resolution with shadowed copies and reasons, and multi-reader fan-out for the neutral directories.
- **Rationale:** differentiates Agent Hub through epistemic honesty and makes write integrity legible rather than hidden.
- **Priority and confidence:** High / High. **Complexity:** XL — depends on accurate write and resolution data plus coordinated changes across core views.
- **Dependencies:** N1 for truthful write and restore data, N2 for scan and agent state, N3 for recovery event and state representation.
- **Risks:** the UI must not suggest stronger guarantees than the transaction and hash checks provide; terminology for shadowing and shared readers needs user validation.
- **Verification:** every committed write presents its transaction state and verified result; interrupted writes display recovery status; resolution views identify winning and shadowed sources with reasons; shared-reader fan-out is visible wherever relevant.

#### N5. Clarify capabilities and polish core interaction

- **Problem and opportunity:** users can confuse counts with installations, misread read-only capabilities, or encounter unclear MCP copy and masking behaviour; keyboard, focus, accessibility and token inconsistencies reduce craft. Trace: approved UI findings, `docs/design/visual-language.md`, `docs/product/skills-ux.md`.
- **Scope:** a read/write capability matrix in Agents and detail views; clarified MCP copy and masking scope; attention-to-Backups deep links; unique-resource versus installation counts; Graphite & Sage refinement; token-drift correction; ⌘K palette; modal focus trapping; keyboard and VoiceOver polish; refreshed screenshots via `pnpm screens`.
- **Rationale:** instrument-grade macOS craft supports adoption and makes limitations as legible as capabilities.
- **Priority and confidence:** High / High for capability and count clarity; **Medium** for interaction improvements until usability-checked. **Complexity:** L.
- **Dependencies:** N2 for reliable capability and availability state; N4 for the trust-oriented information architecture.
- **Risks:** palette scope may grow — prioritise core navigation and actions; confirm whether MCP masking applies to copied values, displayed values, or both.
- **Verification:** capability and count labels are unambiguous in task-based review; keyboard users reach and operate primary actions; modals trap and restore focus; VoiceOver labels and navigation pass a manual review; screenshots reflect the shipped UI.

#### N6. Clear the open-source release gate

- **Problem and opportunity:** the artefact is `UNLICENSED` and private; versioning, naming, signing and notarisation, release automation and public proof of safety are unresolved. Trace: F2.
- **Scope:** choose a licence and a semantic version; resolve the naming collision; configure macOS signing and notarisation; publish a GitHub release workflow; update the README with the five write principles and `kill -9` evidence.
- **Rationale:** public distribution is the stated goal, and packaging quality is part of product trust rather than a post-launch enhancement.
- **Priority and confidence:** High / High that this is a release gate; **Medium** on the best licence, name and distribution setup. **Complexity:** L, including policy decisions, Apple signing setup, release automation and documentation.
- **Dependencies:** N1–N5 must deliver the claims and experience the release materials describe; credentials and licence/name decisions are external inputs.
- **Verification:** the public repository has an approved licence and non-private metadata; the chosen name is unambiguous enough for release; a clean build is signed and notarised as intended; documented release steps work; README claims link to reproducible evidence.

### Next — lifecycle friction and `skills.sh` interop

#### X1. Support safer skill updates and multi-target installs

- **Problem and opportunity:** updating or reinstalling a skill is more fragmented than initial install, and repeated single-target operations add friction. Trace: approved post-1.0 lifecycle direction; the `target-exists` dead end recorded in `scope.md:137`.
- **Scope:** update or overwrite with a file-level diff and backup; reinstall; install to multiple selected targets in one deliberate action; protect cloud-synced read-only zones such as `~/.claude/skills/synced/`.
- **Priority and confidence:** Medium / Medium. **Complexity:** L.
- **Dependencies:** N1 write and restore correctness; N4 transaction presentation.
- **Risks:** define partial success across targets and divergent files; decide whether synced zones are blocked outright or remain inspectable.
- **Verification:** update previews show file-level changes and backup consequences; multi-target actions report per-target outcomes; synced-zone writes are prevented; recovery tests cover partial completion.

#### X2. Interoperate with `skills.sh` lockfiles

- **Problem and opportunity:** users adopting the skills.sh ecosystem lack a clear way to see lockfile drift and provenance. Trace: approved post-1.0 interop direction; `skills-lock.json` v2 with `computedHash`.
- **Scope:** parse supported `skills-lock.json` v2 metadata including `computedHash`; explain drift and provenance; introduce only the sanctioned, scoped online behaviour required for interop, as a deliberate and user-visible network-policy change.
- **Priority and confidence:** Medium / Medium — strategic fit is clear, adoption is unvalidated. **Complexity:** L.
- **Dependencies:** N1's integrity model; N6's release-policy clarity. X1 helps if lockfile operations lead to updates, but does not block read-only inspection.
- **Risks:** lockfile formats may change; unknown or stale provenance needs a representation; the network exception must stay narrow and visible.
- **Verification:** supported lockfiles parse with schema validation; drift and provenance are explained accurately; malformed and changed lockfiles are tested; online requests stay inside the approved boundary.

### Later — expansion and optionality

| ID  | Initiative                                                   | Scope                                                                                                                                                                                                                                     | Dependencies                                                                                         | Complexity / Confidence                              |
| --- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| L1  | **Git URL skill installs**                                   | Install from a repository with understandable origin, revision and recovery semantics through `origin.kind = 'git-url'`. Launch after X2.                                                                                                 | N1's safe install plan; N6's release policy; X2's scoped network precedent (not unrestricted access) | XL / Low until demand and threat model are validated |
| L2  | **Opt-in project-scope inventory**                           | Explicitly added project folders (no background whole-disk scanning) so project-level `.claude/skills`, `.cursor/mcp.json` and `.mcp.json` can be compared with user-level resources.                                                     | N1 reader and precedence semantics; N4 resolution explorer; discovery on repository trust            | XL / Low                                             |
| L3  | **Native MCP export, then previewed writes**                 | Export valid per-agent JSON/JSONC/TOML preserving comments and unknown fields, then enable or move MCP servers between agents through the existing `preview → backup → atomic write` pipeline.                                            | N1 transaction safety; N4 capability clarity; format and secret-handling discovery                   | XL / Low                                             |
| L4  | **Selective adapter expansion and monetisation experiments** | Add adapters only on demonstrated demand with a tested read/write contract (Windsurf, Gemini CLI, Zed, Cline, Amp). Monetisation only on additive layers — a signed binary with auto-update, hosted profiles — while the core stays open. | N6 public launch and usage evidence; separate business discovery                                     | XL / Low                                             |

---

## 10. Prioritisation rationale

1. **Correctness before presentation claims.** N1 and N2 establish that plans, previews, scans and outcomes reflect reality; the UI must not imply guarantees the write path cannot provide.
2. **Make the trust model observable.** N3 and N4 expose recovery and transaction state, directly supporting the chosen differentiation.
3. **Polish the release experience.** N5 improves clarity and accessibility; N6 makes the public release installable, legally distributable and credible.
4. **Validate recurring workflows before expanding them.** X1 and X2 depend on the transaction foundation and need workflow or ecosystem validation.
5. **Defer higher-risk scope.** Git installs, project-level management, MCP writes, broad adapter expansion and monetisation add network, configuration, security or support complexity without evidence that they are launch prerequisites.

---

## 11. Sequencing and dependency map

```text
N1 Safe write / restore semantics ───────┬──> N4 Visible transaction & precedence UX
                                         ├──> X1 Skill lifecycle improvements
                                         ├──> X2 Lockfile interop
                                         ├──> L1 Git URL installs
                                         └──> L3 MCP writes

N2 Scan, availability & support truth ───┬──> N4 Visible capability / resolution UX
                                         └──> N5 Capability clarity

N3 Diagnostics & data recovery ──────────┬──> N4 Recovery status UX
                                         └──> N6 Release evidence

N4 Trust-oriented UI ────────────────────┬──> N5 Interaction polish
                                         └──> X1 Skill lifecycle improvements

N1–N5 ───────────────────────────────────────> N6 Public release gate

N6 + validation ──────────────────────────────> X2, L1, L2, L3, L4
```

Now work proceeds in parallel where it does not depend on truthful outputs. N4 is not complete until N1 and N2 supply reliable state. N6 is a release gate, not a date. Later initiatives are discovery-dependent and need not all proceed.

---

## 12. Success metrics and validation

- **Write integrity:** automated tests demonstrate pre-write rejection of invalid sources, consistent reader handling, complete restore manifests, and successful verification and recovery.
- **State honesty:** setup, scan failure, agent availability and post-write refresh are represented accurately; no unsuccessful scan is treated as confirmation.
- **User understanding:** task-based reviews show users can identify the winning source, shadowed copies, affected readers, operation status and the relevant backup.
- **Accessibility and craft:** core workflows are operable by keyboard and reviewed with VoiceOver; modal focus and labels behave correctly; both themes hold their contrast floors.
- **Release readiness:** licence, package metadata, naming, signing and notarisation, release workflow and README evidence are resolved and verified on a clean install path.
- **Post-launch validation:** before committing to X1, X2 and L1–L4, gather evidence on update frequency, lockfile usage, project-scoped needs, MCP write demand and requests for specific adapters.

These are verification criteria, not claims about current performance or adoption targets.

---

## 13. Assumptions to validate

**With users and community (all currently unvalidated)**

- **A1.** Multi-agent developers experience shared-directory, shadowing and broken-write pain often enough that trust is a selection criterion, not hygiene. Validate through the Setup disclosure and honest sheets in early community builds, plus targeted conversations.
- **A2.** Visible verification (ceremony, `Verified` badge, recovery notices) increases trust rather than reading as noise. Test with early screenshots and issue-tracker sentiment.
- **A3.** The portfolio audience values visible engineering depth over feature count. Strong inference, weak evidence; test the proof-heavy README with peers.
- **A4.** The eventual community wants `skills.sh` and Git interop in a GUI. Defer; probe in issues and discussions before building.

**With the owner (cheap, decision-unblocking)**

- **A5.** Sign-off to reverse the documented "unsigned by decision", as a document plus config change.
- **A6.** Licence choice (today `UNLICENSED` and private) and the contributor-agreement stance before accepting outside pull requests if future relicensing must stay possible.
- **A7.** The rename decision at the gate — collision plus generic-name weakness — presented with the "last cheap moment is pre-signing" framing.
- **A8.** Update appetite at the gate: a Sparkle-style feed versus manual download.

**Known unknowns (accept and monitor)**

- Real-world failure modes of the write path outside fixture homes; F1's gaps blind the project until fixed.
- The trajectory and stability of the Vercel `skills` CLI and lockfile v2.
- Post-February-2027 Copilot replacement semantics.

---

## 14. Traceability

| Recommendation                                                         | Supporting findings                                                                           | Evidence                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trust-core fixes as release blockers (§7 core 1–4)                     | F-01, F-02, F-03/F-04, F-06, F-07, F3, F1                                                     | `write-path.md:69` (conflicts block), `:70,108` (reader and symlink semantics), `:185` (unresolved surfacing); `diagnostics.md:86-126` (event spec), `:162` (rate limiter); `plan.ts:189-224`, `plan.ts:311-315`, `WriteSheet.vue:98-176,259-263`, `composition.ts:68-71`, `report.ts` |
| Commit ceremony, `Verified`, recovery notice (§5.1.1)                  | F1 plus no competitor evidence of recovery                                                    | `write-path.md:21-27` (five principles), `:171-185` (recovery table); `kill -9` testing; Loadout offers backup only                                                                                                                                                                    |
| One reader model, fan-out everywhere (§5.1.2)                          | F-02, F-03/F-04; Skill Cabinet's uninstall reader preview as partial parity                   | `GLOSSARY.md:82-85` (Reader), `write-path.md:70,161`                                                                                                                                                                                                                                   |
| Precedence and `Shadowed` chains (§5.1.4)                              | Glossary term defined, silent-absence risk, no competitor surfacing it                        | `GLOSSARY.md:110-113`; technical audit on format drift; competitive audit                                                                                                                                                                                                              |
| Setup before scan; honest availability (§5.1.7)                        | F-05                                                                                          | `composition.ts:68-71`; `GLOSSARY.md:11-14`                                                                                                                                                                                                                                            |
| Distribution as release gate including licence and signing (§7.11)     | F2, F4                                                                                        | `package.json:4-8`; `electron-builder.yml:31-33`; `scripts/sweep.mjs` manual only                                                                                                                                                                                                      |
| Adapter verification over breadth; Copilot calendar item (§7 core 5)   | F-08; format drift; Copilot removal February 2027                                             | Technical audit; `round-trip.md:146-148`                                                                                                                                                                                                                                               |
| Defer `skills.sh` and Git interop; interop not registry (§6 C, §7.8–9) | Confirmed constraint; `WritePlan.origin` alignment; lockfile v2 standard; SkillDeck precedent | `write-path.md:51`; competitive audit 2026-11-23                                                                                                                                                                                                                                       |
| Anti-goals (§8)                                                        | Competitor ownership of each lane; silent-absence failure mode; ADR-0005; offline constraint  | Competitive audit; `diagnostics.md:3,134`; technical audit                                                                                                                                                                                                                             |
| Monetise only additive online layers; never paywall trust (§6 D)       | Confirmed goal; Skill Cabinet price as pricing evidence not demand; zero installed base       | Competitive audit                                                                                                                                                                                                                                                                      |
| Rename decision at the gate (§7.10)                                    | Andy-usa/AgentHub collision; generic-name weakness; last cheap moment is pre-signing          | Competitive audit; F2                                                                                                                                                                                                                                                                  |

---

**Bottom line.** Agent Hub's engineering is already ahead of its market; its interface and release shell are behind its own engineering. The winning move is the one the confirmed goals already imply: close the trust-honesty contracts, render them in an instrument-grade macOS surface that makes the transaction visible, gate the release on packaging done as deliberate documented decisions, and keep every online and commercial ambition in the reserve lane until there is something trustworthy for it to attach to.
