# Agent Hub — Competitive and ecosystem landscape

**Research date:** 2026-11-23
**Method:** primary-source web fetches (official sites, documentation, repositories) with DuckDuckGo HTML as discovery fallback. The configured web-search API returned HTTP 403 on every attempt. Source identifiers `[S#]` map to the table in §7. No repository file was modified.
**Labels:** **Fact**, **Inference**, **Hypothesis**, **Unknown**.

---

## 1. Executive summary

- **The "local-first macOS GUI for agent resources" niche is no longer empty — it is crowded.** Seven native macOS applications were verified in or adjacent to this exact category: **Zurek**, **Skill Cabinet**, **Loadout**, **SkillDeck**, **Skills Manager**, **MCP Orchestrator**, and a same-named **Andy-usa/AgentHub**. Five are free or MIT; the only verified paid product is Skill Cabinet at **$19 one-time**. "Local-first, offline, no account, no telemetry, native, filesystem-watch refresh" is now table stakes, not a moat. **[Fact: S5–S11]**
- **The closest overlap is Zurek** (free, MIT, SwiftUI): scans real JSON/TOML/`SKILL.md`/rules files across Claude Code, Claude Desktop, Cursor, Codex, VS Code, Windsurf, OpenCode, Copilot, Antigravity and Amp; a structured MCP editor that writes "only the block you touched"; a bundled marketplace. **Loadout** is deepest on plugins, usage analytics and backup-before-write, but is Claude Code-centric. **Skill Cabinet** is deepest on cross-agent skill visibility ("Missing somewhere"), symlink sharing, duplicate merging and chat-log usage analytics. **[Fact: S5, S6, S7]**
- **No verified competitor combines all three of Agent Hub's pillars** — cross-agent **skills + plugins + MCP** inventory and editing for the full five-agent set, with **crash-safe filesystem writes**. That intersection is the defensible position, but each individual pillar is already contested. **[Inference, from S5–S11]**
- **Distribution has consolidated around Vercel's `skills` CLI and skills.sh** (79 agents, lockfile v2 with content hashes, telemetry-driven leaderboard, security audits, experimental npm-bundled skill sync). Competing on distribution is likely futile; **interoperating with the lockfile and registry** is the smarter play. **[Fact: S3, S4; Inference on strategy]**
- **Native management is improving fast and is the biggest long-term threat.** Claude Code has `/skills`, `/doctor` (unused skills, MCP and plugins versus context cost), symlink dedup and documented name-collision precedence; VS Code ships an **Agent Customizations editor** (skills, MCP, plugins, hooks) plus a Customization Marketplace and **multi-harness support (Copilot, Claude, Codex)**; Cursor has Customize plus Marketplace plus enterprise MCP allowlists. None offers **cross-agent** visibility. **[Fact: S12–S16]**
- **Market signals:** Smithery's MCP proxy and managed identity shut down on 31 October and folded into Arcade (an auth platform); Docker pushes containerised MCP catalogues and gateway governance; the official MCP registry is in preview with an API freeze; cloud-managed skill sources (claude.ai-synced skills, Copilot Global, OpenCode Console) are spreading; ecosystem churn is extreme (Continue EOL into Cursor, Roo Code archived into Zoo Code, Tabnine CLI now an OpenCode distribution, the Codex skills directory moved from `.codex/skills` to `.agents/skills`). **[Fact: S17–S22]**

---

## 2. Market framing and shortlist

**Category:** cross-agent configuration and resource management for AI coding agents ("agent ops" developer utilities), macOS prosumer segment.

**Core job (from the repository's scope):** users running two to five coding agents on one Mac need a single trustworthy inventory of skills, plugins and MCP servers, with safe edits, no manual JSON/JSONC/TOML surgery, and no silent shadowing through shared directories.

**Assumptions made here, not verified:** individual developers rather than enterprise administrators are the buyer; the filesystem remains the source of truth; the Agent Skills open format keeps converging rather than fragmenting. **[Hypothesis]**

| #   | Product                                                       | Type                       | Why included                                                                                              |
| --- | ------------------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------- |
| 1   | Zurek                                                         | Direct, OSS                | Same job, same platform, same local-first architecture; broadest agent coverage                           |
| 2   | Skill Cabinet                                                 | Direct, paid               | Same job (skills subset); strongest cross-agent visibility and usage analytics; only verified price point |
| 3   | Loadout                                                       | Direct, OSS                | Same job including plugins and MCP; Claude Code-centric with generic folder discovery                     |
| 4   | SkillDeck                                                     | Direct, OSS                | Skills-only GUI; skills.sh integration; symlink and lockfile model                                        |
| 5   | Skills Manager (yibie)                                        | Direct, OSS                | Skills-only GUI; 44 agents; discovery and lifecycle                                                       |
| 6   | MCP Orchestrator                                              | Direct-adjacent, free beta | MCP gateway architecture plus `SKILL.md` deployment; competes on the MCP pillar differently               |
| 7   | Andy-usa/AgentHub                                             | Direct, OSS, embryonic     | **Name collision**; identical pitch (skills, MCP, plugins, CLI), three agents                             |
| 8   | Vercel `skills` CLI / skills.sh                               | Indirect, OSS              | De-facto skill distribution standard; CLI substitutes for GUI install and management                      |
| 9   | Rulesync                                                      | Indirect, OSS              | Unified generate, import and convert across ~60 tools including all five targets; project and global      |
| 10  | Ruler                                                         | Indirect, OSS              | Single-source-of-truth rules, MCP, skills and subagent propagation; ~3k stars                             |
| 11  | mcpm                                                          | Indirect, OSS              | MCP-only CLI manager: profiles, registry, per-client config including OpenCode and Codex                  |
| 12  | Toolbase                                                      | Adjacent                   | MCP platform and registry, team-oriented                                                                  |
| 13  | Docker MCP Catalog and Toolkit                                | Adjacent                   | Containerised server catalogue, profiles, gateway; enterprise governance                                  |
| 14  | Smithery into Arcade                                          | Adjacent (cautionary)      | Registry and proxy pivot; the proxy shut down                                                             |
| 15  | Official MCP Registry                                         | Ecosystem                  | Neutral substrate for MCP discovery                                                                       |
| 16  | Native: Claude Code, OpenCode, Cursor, VS Code Copilot, Codex | Built-in substitutes       | Define the floor of free functionality Agent Hub must beat                                                |

Emerging and low confidence (search snippets only, not profiled): **SkillMD** (skillmd.com, "safety-reviewed registry" with CLI and MCP) and **mdskills.ai** (directory of skills, plugins, MCP and rules). **[Unknown — S23]**

---

## 3. Direct competitor profiles

### 3.1 Zurek — zurek.app — free, MIT, v1.0.0, macOS 14+, universal SwiftUI **[Fact: S5]**

- **Vendor positioning:** "One home for every MCP, skill & agent… No account. No cloud… no telemetry."
- **Verified capabilities:** scans real config files (JSON, TOML, `SKILL.md`, rules) with no import; a unified searchable library grouped by tool; a structured MCP editor (command, args, env, HTTP as form fields) that saves "only the block you changed"; skills, agents and rules browsable and editable; a marketplace (marketplace.zurek.app) with bundles and guided environment-variable setup; install to one or several clients at once; Finder and editor reveal.
- **Agent coverage (vendor claim):** Claude Code, Claude Desktop, Cursor, Windsurf, Codex, Copilot, Antigravity, OpenCode, VS Code, Amp.
- **Gaps versus Agent Hub:** plugin management not mentioned **[Unknown]**; duplicate and shadowing diagnostics not mentioned **[Unknown]**; usage analytics not mentioned **[Unknown]**; crash consistency (atomic and journaled writes) not documented — "safe writes" is a block-scoping claim, not a crash-safety claim **[Inference]**.
- **Assessment:** breadth plus marketplace plus free price. Brand new at v1.0.0, so depth is unproven. **[Inference]**

### 3.2 Skill Cabinet — flaviocopes.com — $19 one-time, source ZIP included, v1.8.0 released 2026-11-20, macOS 14+, Intel and Apple silicon **[Fact: S6]**

- **Verified capabilities:** eight agents (Cursor, Claude Code, Codex, Gemini CLI, OpenCode, Droid, Pi, Amp); a per-skill row of icons showing **which agents load it**; a "Missing somewhere" filter with one-click **Add to** (symlink; plugin skills copied instead); **Similar skills** duplicate detection (local, non-AI) with **Merge with AI**; usage counts mined from JSONL/JSON/SQLite chat logs (60-day default, kept current by a file watcher); an **Unused** filter; repeated-task mining that drafts skills through the user's own Claude Code or Codex CLI; rename with frontmatter update; uninstall to Trash with a preview of which agents lose access; a concurrent-edit warning before overwrite; a bundled `skillscout` CLI (`list --missing`, `--json`, `merge --dry-run`).
- **Explicit non-goals (vendor):** does not manage plugin or built-in skills (lists and copies only); eight agents only; no cloud sync; AI features send chat and skill content through the user's CLI account.
- **Vendor compatibility map:** six of eight agents share `~/.agents/skills`; Cursor and OpenCode also read `~/.claude/skills`; Claude Code and Amp read only their own folder. This conflicts with the repository's "four agents read `~/.agents/skills`" claim — see §6.
- **Assessment:** the clearest articulation of Agent Hub's exact pain ("You wrote a skill for Claude Code. Does Codex see it?"), plus usage analytics and paid-product polish. Skills-only, with an eight-agent ceiling. **[Fact for scope; Inference for assessment]**

### 3.3 Loadout — loadout.migsilva.dev — free MIT, v0.7.0, macOS 15+, signed and notarised SwiftUI **[Fact: S7]**

- **Verified capabilities:** inventory of **five config types** (skills, slash commands, subagents, MCP servers, plugins); generic discovery via `~/.<assistant>/skills` with a claim that future agents appear without a new version, and an explicit Antigravity exception; personal, project and plugin scopes; disable-by-move to `~/.claude/skills-off`; MCP on/off without deleting (global `~/.claude.json` plus per project); a **plugin manager** with marketplace provenance, per-type counts, and removal from registry, settings and Trash **after backup**; an editor with live frontmatter validation, token budget, and a refusal to write a file it knows is broken; usage mining from session logs with explicit "unsupported format" honesty rather than fake zeros; **backup before every write**; an "Ask" refactor through the claude, codex or opencode CLI on a working copy with per-change accept/reject; keeps its own state out of `~/.claude`.
- **Gaps:** Claude Code-centric depth; Codex and OpenCode support is folder-generic rather than format-aware **[Inference]**; the homepage lists Codex skills at `~/.codex/skills` while its own guide says current docs use `.agents/skills` — an internal inconsistency **[Fact: S7 versus S22]**.
- **Notable:** documents Claude Code built-ins `/skill-doctor`, `skillUsage` counters in `~/.claude.json`, the `/mcp` toggle and `/checkup` as an alias of `/doctor` (third-party evidence, not re-verified in Anthropic primary docs). **[Fact-of-claim, medium confidence]**

### 3.4 SkillDeck — github.com/crossoverJie/SkillDeck — free MIT, macOS 14+, Homebrew cask **[Fact: S8, dated 2026-02-17 — may be stale]**

- **Verified capabilities (as of the post):** five agents (Claude Code, Codex, Gemini CLI, Copilot CLI, OpenCode) auto-detected through binaries; a deduplicated skill list with per-agent badges; GitHub repository install (clone, scan `SKILL.md`, batch symlink, lockfile update); an in-app skills.sh leaderboard browser; a split-pane `SKILL.md` editor; agent-assignment toggles via symlinks; an update checker using git tree-hash diffing; FSEvents refresh around 500 ms; a canonical `~/.agents/skills` plus `~/.agents/.skill-lock.json` model ("filesystem is the database", zero lock-in).
- **Roadmap (vendor, February 2026):** project-level skills, menu bar, dependency graph, bulk operations. Project-level was **missing** at publication; current status **Unknown**.
- **Claim to discount:** "the first desktop interface for this workflow — everything else is CLI-only" is contradicted by Skill Cabinet, Zurek, Loadout and Skills Manager. **[Fact that the claim is false today]**

### 3.5 Skills Manager (yibie) — gtdstudy.com/skills-manager — free MIT, native macOS **[Fact: S9]**

- **Verified capabilities (vendor page):** 44 registered agents; skills.sh and community-repository discovery with full-site search; install to one or all agents with path handling; LLM sandbox testing; version tracking, update checks, starring and removal; FSEvents real-time sync; fully local and offline; a Chinese summary catalogue with on-demand translation.
- **Gaps:** MCP and plugins out of scope **[Missing per stated scope]**; crash safety and duplicate diagnostics not mentioned **[Unknown]**.

### 3.6 MCP Orchestrator — mcporchestrator.app — free beta, macOS 15+, Swift/SwiftUI with a background daemon **[Fact: S10]**

- **Architectural difference:** a **single-endpoint MCP proxy and gateway** — clients (Cursor, Claude Code, Claude Desktop, Codex per the landing page) point at it instead of at each server. Manages Node and Python runtimes; per-tool enable/disable and **tool-description editing** to cut context tokens; logs, health and start/stop; writes standard config paths (`.cursor/mcp.json`, `~/.claude.json`); **`SKILL.md` deployment** to Claude Code, Cursor and Codex with a token-impact preview; Sparkle updates.
- **Why it matters:** it competes on the MCP pillar with runtime control a filesystem manager cannot match (tool trimming, centralised auth), at the cost of a daemon dependency — and it does not inventory what is already scattered on disk. **[Inference]**

### 3.7 Andy-usa/AgentHub — github.com/Andy-usa/AgentHub — free MIT, 0 stars, 2 commits, arm64 only **[Fact: S11]**

- Same name and a near-identical pitch: a SwiftUI dashboard of skills, MCP, plugins and CLI status across **Claude Code, Codex, Trae Solo**; cross-agent symlink sync; a config editor; a menu bar item; "Hot Store" curation; zero telemetry.
- **Assessment:** embryonic and not a functional threat today, but a **naming and SEO collision** and evidence that the idea is being independently reinvented. **[Inference]**

---

## 4. Indirect CLI competitors

### 4.1 Vercel `skills` CLI and skills.sh **[Fact: S3, S4]**

- `npx skills add/find/list/use/check/update/remove/init`; project-default with `-g` for global; **79 agents** ("OpenCode, Claude Code, Codex, Cursor, and 75 more"); detects installed agents; `skills-lock.json` **v2 with per-skill SHA-256 `computedHash`** (public test vectors) and a pinned git `commit`; `--frozen-lockfile` restore; an experimental `experimental_sync` that links skills shipped inside npm dependencies and installs packs from a `skills` field in `package.json`; a programmatic API (`import { installSkills } from 'skills'`); anonymous telemetry (opt out with `DISABLE_TELEMETRY` or `DO_NOT_TRACK`) powering the leaderboard; a **Security audits** section on skills.sh; MIT.
- The leaderboard shows vendor-reported install counts in the millions for top skills (for example find-skills at 4.5M). These are telemetry counters, not audited user numbers. **[Fact-of-claim]**
- **Strategic read:** this is the distribution layer with network effects. Agent Hub should read and write its lockfile and surface `computedHash` drift rather than build a rival registry. **[Inference/Hypothesis]**

### 4.2 Rulesync — ~1.6k stars, MIT, Node CLI plus Homebrew plus a single binary **[Fact: S1]**

Generates rules, ignore files, MCP, commands, subagents, skills, hooks and permissions for ~60 targets including all five Agent Hub targets (with separate `opencode` v2 and `opencodev1` targets); imports from existing configs; converts between tools; supports global mode, plugin-packaging targets and fetching official skills.

Its README is also a **churn chronicle**: Continue EOL (joined Cursor 2026-06-18, repository read-only), Roo Code EOL (archived; community continuation Zoo Code), Tabnine CLI legacy (the new `tabnine` is an OpenCode distribution), the Antigravity 2.0 IDE/CLI split, Rovo Dev EOL announced, Reasonix archived. **[Fact]**

### 4.3 Ruler — ~3k stars, MIT **[Fact: S2]**

`.ruler/` as a single source of truth, propagated into per-agent rules files; **MCP propagation** with merge and overwrite strategies into `.mcp.json`, `.cursor/mcp.json`, `.codex/config.toml`, `opencode.json` and others; **skills propagation** (experimental, default on) into each agent's native directory; subagents (experimental, default off) including OpenCode permission mapping; `.bak` backups plus `revert`; dry-run; gitignore management; global config at `~/.config/ruler`.

Two directly relevant statements: "Ruler never writes MCP configuration files outside your project root" (user-level MCP editing is out of scope), and it **reports duplicate or conflicting skill copies**, noting that "OpenCode itself can still report duplicate names because it also discovers `.claude/skills/` and `.agents/skills/`". **[Fact]** This validates the shadowing pain and leaves user-level GUI editing open. **[Inference]**

### 4.4 mcpm — mcpm.sh, MIT **[Fact: S19]**

CLI: search a curated registry, global install, **profiles**, `mcpm client edit cursor`, run and share servers. The client list includes Claude Code, Cursor, Windsurf, VS Code, Cline, Roo, **OpenCode (per-server enable/disable)**, Goose, Gemini CLI, **Codex CLI**, Qwen, Trae and 5ire. MCP-only; no skills or plugins.

---

## 5. Adjacent platforms and registries

- **Toolbase** (gettoolbase.ai): "MCP platform and registry… connect any MCP and app to your favorite AI"; vendor claim of 2,000+ users with enterprise logos; clients shown are ChatGPT, Claude, Gemini, VS Code, Cursor, Windsurf and Goose. Pricing **Unknown** (not verified). Now dashboard and platform-led rather than a local file manager. **[Fact-of-claim: S20]**
- **Docker MCP Catalog and Toolkit:** 300+ verified containerised servers with a catalogs/profiles/clients model and an **MCP Gateway** routing for Claude Code, Cursor and Zed; the Gateway sits under "Docker AI Governance" and is **invite-only**. It solves the same "configure once per app" pain through containers and a proxy rather than file management. **[Fact: S18]**
- **Smithery into Arcade:** a banner states that Smithery's MCP Proxy and managed identity **shut down on 31 October** (year not stated on the page; presumed 2026 **[Inference]**); it is now part of Arcade, an auth and credentials platform. A cautionary signal for standalone MCP-proxy businesses. **[Fact: S17]**
- **Official MCP Registry** (modelcontextprotocol/registry): preview launched 2025-09-08; **API freeze v0.1** announced 2025-10-24; namespace ownership via GitHub OAuth, OIDC, DNS or HTTP; OSV.dev malware checks; an `mcp-publisher` CLI. README updates are dated 2025; current GA status **Unknown**. **[Fact: S21]**
- **Atlassian TWG CLI:** keeps shared content in its own config directory and **creates discovery links under `~/.agents/skills`**, "used by Codex, Cursor, Gemini CLI, GitHub Copilot, Rovo Dev, and other agents", linking into agent-specific directories when needed. Vendors themselves are now writing into the shared directory, which means more writers and more shadowing and conflict cases. **[Fact via search snippet: S22 — medium confidence; Inference]**

---

## 6. Native agent management (the free floor)

| Agent                            | Skills                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | MCP                                                                                                                                                                                                                                                       | Plugins                                                                   | Cross-agent view                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------ |
| **Claude Code** [S12]            | Agent Skills standard; enterprise, personal, project, nested, add-dir, plugin and claude.ai-synced locations; commands merged into skills; `/skills`, `/reload-skills`, live file watching; **documented name-collision precedence** (enterprise > personal > project; plugin skills namespaced); **symlink dedup** ("loads once even if several locations point at the same target"); `skillOverrides`, `disableBundledSkills`; `/doctor` audits unused skills, MCP and plugins against context cost; synced skills are download-only into `~/.claude/skills/synced/` (local edits overwritten, `.trash` recovery) | `/mcp` plus config; `/doctor` coverage                                                                                                                                                                                                                    | `/plugin` menu, marketplaces, skills-directory plugins                    | **Missing**                                |
| **OpenCode** [S13]               | Global `~/.config/opencode/skills` plus compatibility `~/.claude/skills` and `~/.agents/skills`; project `.opencode/skills`, `.claude/skills`, `.agents/skills`; **documented precedence: later source wins** (built-in < `.claude` < `.agents` < global < project < explicit config); path-derived case-sensitive ids; `skill` permissions allow/ask/deny; HTTP catalogues; Console workspace sharing; v2 "does not enforce" the kebab-case and 1–64 character contract                                                                                                                                            | `opencode.json`                                                                                                                                                                                                                                           | Plugins exist (per repository brief)                                      | **Missing**                                |
| **Cursor** [S14]                 | `.cursor/skills/` per third-party maps **[Fact from third party; native skills UI not directly verified — Unknown]**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | **Customize page UI**, one-click Marketplace install, `mcp.json` (project `.cursor/` and global `~/.cursor/`), interpolation, static OAuth, per-server toggles, an MCP Logs panel, **team marketplaces, enterprise MCP allowlist and network sandboxing** | Cursor Marketplace and team plugins                                       | **Missing**                                |
| **VS Code Copilot** [S15, S16]   | **Agent Customizations editor** ("Chat: Open Customizations"): create, browse, install and repair skills; Customization Marketplace (Preview, GitHub Feed); per-harness locations — Copilot `.github/skills` and `~/.copilot/skills`, **Claude harness (`.claude/skills`) and Codex harness (`.agents/skills`) run natively**; the deprecated Local harness also reads `~/.claude/skills` and `~/.agents/skills` (removal **February 2027**); strict name validation, where invalid names **silently fail to load**; duplicates both listed; skills-from-MCP (experimental); extension `chatSkills` contribution    | Guided Add Server flow, Global ("Copilot Global", shared with Copilot CLI) versus workspace `.mcp.json`, disable and uninstall UI, trust prompts                                                                                                          | Agent Plugins and plugin marketplaces                                     | **Missing** (per-harness, not cross-agent) |
| **Codex CLI** [S22, S2, S5, S16] | Current documentation names **`.agents/skills`** (user and repository); `.codex/skills` is legacy (Loadout guide; the VS Code Codex-harness table corroborates `~/.agents/skills`). Primary docs at developers.openai.com **blocked (403)**, so the directory claim rests on secondary sources                                                                                                                                                                                                                                                                                                                      | `~/.codex/config.toml` `[mcp_servers.*]` (corroborated by Zurek, Ruler and mcpm)                                                                                                                                                                          | `[plugins]` in `config.toml` per the Andy-usa README **[low confidence]** | **Missing**                                |

---

## 7. Feature comparison matrix

Statuses: **A**vailable, **P**artial, **M**issing, **U**nknown, **N/A**. "Missing" appears only where scope is explicitly stated or reliably evidenced; absence from a landing page means Unknown. The Agent Hub column reflects this repository's implemented scope, not third-party verification.

| Capability                               | Agent Hub                               | Zurek                            | Skill Cabinet                      | Loadout                       | SkillDeck                      | Skills Mgr              | MCP Orch.                                | skills CLI            | Rulesync            | Ruler                             | mcpm            |
| ---------------------------------------- | --------------------------------------- | -------------------------------- | ---------------------------------- | ----------------------------- | ------------------------------ | ----------------------- | ---------------------------------------- | --------------------- | ------------------- | --------------------------------- | --------------- |
| Cross-agent skill inventory (user level) | A                                       | A                                | A (8 agents)                       | A (generic folders)           | A (5 agents)                   | A (44 agents)           | P (own deployments)                      | A (`list`)            | P (import/generate) | P (source of truth)               | N/A             |
| Project-level scope                      | M (deferred)                            | U                                | U                                  | A                             | M → roadmap                    | U                       | P                                        | A (default)           | A                   | A                                 | P (profiles)    |
| Duplicate and shadowing diagnostics      | A (Shadowed term)                       | U                                | A (similar skills, copies grouped) | U                             | P (dedup badges)               | U                       | U                                        | P (hash drift)        | U                   | P (conflict warnings)             | U               |
| Share or link a skill across agents      | A (neutral dirs)                        | P (multi-client install)         | A (symlink "Add to")               | A                             | A (toggles)                    | A (multi-install)       | P (deploy and sync)                      | A (multi-agent add)   | A (generate)        | A (copy)                          | N/A             |
| `SKILL.md` editor with validation        | M (no in-app editing; read-only detail) | P (editable; validation unknown) | P (edit and rename rules)          | A (refuses broken writes)     | P (editor; validation unknown) | U                       | U                                        | M (init template)     | P (validate)        | P (validate)                      | N/A             |
| MCP inventory across agents              | A                                       | A                                | M (out of scope)                   | P (Claude-centric)            | M                              | M                       | P (own servers)                          | N/A                   | P (generate)        | P (project only)                  | A               |
| MCP editing in place (JSON/JSONC/TOML)   | M (read-only by scope)                  | A (JSON and TOML, block-scoped)  | M                                  | P (toggle/remove)             | M                              | M                       | P (writes standard paths; gateway model) | N/A                   | P (generate)        | P (merge/overwrite, project only) | A (client edit) |
| Plugin inventory and management          | A (inventory, read-only)                | U                                | P (list and copy only)             | A (Claude Code)               | U                              | U                       | U                                        | N/A                   | P (plugin targets)  | M                                 | N/A             |
| Usage analytics from session logs        | M (explicitly out of scope)             | U                                | A                                  | A                             | U                              | U                       | M                                        | M                     | M                   | M                                 | M               |
| Registry or GitHub install               | M (local path only)                     | A (marketplace)                  | U                                  | U (templates)                 | A (skills.sh + GitHub)         | A (skills.sh)           | P (npm/PyPI/GitHub)                      | A                     | A (`fetch`)         | M                                 | A (curated)     |
| Skill update checking                    | M (deferred)                            | U                                | U                                  | U                             | A (git tree hash)              | A                       | U                                        | A (`check`/`update`)  | U                   | M                                 | U               |
| Backup and safe writes                   | **A (crash-safe, journaled, verified)** | P ("safe writes" claim)          | P (Trash plus conflict warning)    | P (backup before every write) | U                              | U                       | U                                        | P (lockfile hashes)   | U                   | A (`.bak` plus revert)            | U               |
| Local-first, no account                  | A                                       | A                                | A (AI via own CLI)                 | A (Ask via own CLI)           | A                              | A (sandbox uses an LLM) | P (daemon plus runtime downloads)        | P (telemetry opt-out) | A                   | A                                 | A               |
| Price                                    | Open source (goal)                      | Free MIT                         | **$19 one-time**                   | Free MIT                      | Free MIT                       | Free MIT                | Free beta                                | Free MIT              | Free MIT            | Free MIT                          | Free MIT        |

---

## 8. Positioning: where the moat is, and where it is not

**No longer differentiators (table stakes):** native UI, local-first and offline, no telemetry, filesystem-watch refresh, symlink sharing, skills.sh browsing, JSON and TOML MCP editing. Each is claimed by at least two verified competitors. **[Fact base: S5–S11; Inference]**

**Defensible gaps, evidence-backed:**

1. **The full triad (skills + plugins + MCP) across all five target agents.** Zurek's plugin support is Unknown; Loadout has plugins but is Claude-centric; Skill Cabinet explicitly excludes plugin and MCP management; Skills Manager and SkillDeck are skills-only; only the embryonic namesake covers the triad, for three different agents. **[Inference from the matrix]**
2. **Crash-safe writes as a demonstrated guarantee.** Competitors claim "safe writes" (block scoping), backups, Trash and conflict warnings; **none documents atomic and journaled crash consistency**. Given the repository's crash-safety emphasis, this is a real, testable differentiator — but only if it is surfaced in UX (recovery, integrity checks), not merely implemented. **[Inference; Hypothesis on user value]**
3. **Cross-agent shadowing and precedence explanation.** Claude Code and OpenCode document their _own_ precedence rules; Ruler warns about OpenCode duplicates; Skill Cabinet shows _who loads what_. Nobody verified shows the **effective resolved skill set per agent, with the reason a skill is shadowed or ignored** (including VS Code's silent-fail name rules and Claude's reserved names). This is the most on-brief wedge. **[Inference from S2, S6, S12, S13, S15]**
4. **Provenance and drift.** Distinguishing own, plugin, built-in, claude.ai-synced and npm-bundled skills, and detecting local edits against `skills-lock.json` `computedHash`. The hash specification is public with test vectors, and no GUI was verified to use it. Synced skills are download-only zones a manager must not corrupt. **[Fact: S3, S12; Inference on the gap]**

**Where CLI tools and built-ins outcompete a GUI:**

- **Distribution and network effects:** the skills.sh leaderboard, audits and 79-agent CLI. Do not fight it; integrate. **[Inference]**
- **Team and git workflows, CI:** Rulesync and Ruler generate configs into repositories, support dry-run and revert, and manage gitignore — a GUI file manager does not fit PR review. **[Inference from S1, S2]**
- **Enterprise governance:** Cursor MCP allowlists and network sandboxing, VS Code organisation policies, Docker AI Governance. **[Fact: S14, S15, S18]**
- **Runtime MCP control:** proxies (MCP Orchestrator, Docker Gateway) trim tools and descriptions and centralise auth, which is impossible for a pure filesystem manager. **[Fact: S10, S18]**
- **Per-agent deep diagnostics:** Claude `/doctor`, `/skill-doctor` (third-party evidence) and the VS Code Customizations editor with Repair. The free floor keeps rising. **[Fact: S12, S15; medium confidence on `/skill-doctor`]**

**Monetisation reality:** five free MIT GUIs and a $19 one-time anchor; registries and proxies (Smithery, Toolbase) pivoted to platforms and auth. A paid Agent Hub needs depth beyond inventory — safety guarantees, usage insight, time saved — and Skill Cabinet is the live experiment to watch. **[Fact base; Hypothesis]**

---

## 9. Facts, inferences, hypotheses, unknowns

**Facts (primary-source verified, accessed 2026-11-23)**

- F1. Agent Skills is an open standard (folder plus `SKILL.md`, progressive disclosure), Anthropic-originated, at agentskills.io. [S24]
- F2. Vercel `skills` CLI: 79 agents, project and global install, lockfile v2 `computedHash` plus pinned commits, experimental npm-dependency skill sync, telemetry opt-out, MIT. [S3]
- F3. Rulesync supports rules, MCP, commands, subagents, skills, hooks and permissions across ~60 targets including separate OpenCode v1/v2 (1.6k stars). Ruler (3k stars) propagates MCP, skills and subagents, ships `.bak` plus `revert`, never writes MCP outside the project root, and reports OpenCode duplicate-name conflicts. [S1, S2]
- F4. Zurek: free MIT SwiftUI, macOS 14+, scans JSON/TOML/`SKILL.md`/rules across ten named clients, block-scoped MCP editor, marketplace, v1.0.0. [S5]
- F5. Skill Cabinet: $19 one-time with source, v1.8.0 (2026-11-20), eight agents, symlink sharing, local duplicate detection, AI merge via the user's CLI, usage from JSONL/JSON/SQLite, Trash uninstall, `skillscout` CLI; explicitly no plugin management and no cloud. [S6]
- F6. Loadout: free MIT, macOS 15+, v0.7.0; five config types including a plugin manager; backup before every write; validation that refuses broken writes; usage mining with explicit unsupported-format marking; generic `~/.<assistant>/skills` discovery. [S7]
- F7. SkillDeck (February 2026 post): free MIT, five agents, skills.sh browser, git-hash update checks, `~/.agents/.skill-lock.json`, FSEvents around 500 ms; project-level on the roadmap. [S8]
- F8. Skills Manager: free MIT, 44 agents, skills.sh discovery, multi-agent install, LLM sandbox, FSEvents, offline. [S9]
- F9. MCP Orchestrator: free beta, macOS 15+, daemon gateway, runtime management, per-tool trimming and description editing, `SKILL.md` deployment to three agents. [S10]
- F10. Andy-usa/AgentHub exists: same name, 0 stars and 2 commits, SwiftUI, Claude Code/Codex/Trae Solo, skills plus MCP plus plugins plus CLI. [S11]
- F11. Claude Code: documented skill locations including claude.ai-synced (download-only, overwrites local edits), name-collision precedence, symlink dedup, live watching, `/doctor` context-cost audit, commands merged into skills. [S12]
- F12. OpenCode: compatibility reads of `~/.claude/skills` and `~/.agents/skills` (global and project), later-source-wins precedence, path-derived ids, skill permissions, HTTP catalogues; v2 does not enforce the name contract. [S13]
- F13. Cursor: Customize UI plus Marketplace one-click MCP install, project and global `mcp.json`, interpolation, static OAuth, team marketplaces, enterprise MCP allowlist and network modes. [S14]
- F14. VS Code: Agent Customizations editor plus Customization Marketplace (Preview); multi-harness skills (Copilot `.github/skills` and `~/.copilot/skills`, Claude `.claude/skills`, Codex `.agents/skills`); Local harness deprecated, removal February 2027; invalid skill names silently fail; Copilot Global MCP config shared with Copilot CLI. [S15, S16]
- F15. The Smithery MCP proxy and managed identity shut down on 31 October; Smithery is now part of Arcade. [S17]
- F16. Docker MCP Catalog: 300+ verified containerised servers; the Gateway (Claude Code, Cursor, Zed) is invite-only under Docker AI Governance. [S18]
- F17. mcpm: MIT CLI, profiles, curated registry, client integration including OpenCode and Codex with per-server enable/disable. [S19]
- F18. Official MCP Registry: preview 2025-09-08, API freeze v0.1 2025-10-24, namespace auth, malware checks. [S21]

**Inferences**

- I1. The niche is crowded; local-first, native and offline are table stakes, not a moat.
- I2. Agent Hub's strongest wedge is triad coverage across five agents, plus demonstrated crash safety, plus cross-agent shadowing explanation, plus lockfile drift and provenance.
- I3. Distribution should interoperate with the `skills` CLI and skills.sh rather than compete.
- I4. Native built-ins (the VS Code editor, Claude `/doctor`, Cursor Customize) will absorb single-agent management; only cross-agent work stays unserved.
- I5. More vendors writing into `~/.agents/skills` (Atlassian TWG, the `skills` CLI, GUIs) increases conflict and shadowing frequency, which grows demand for the core job.
- I6. Compatibility-directory maps are version-dependent and already contradictory across sources; a versioned, tested map is itself a maintenance moat.

**Hypotheses**

- H1. Users will pay (roughly $19–49 one-time) for safety and usage insight, not for inventory alone.
- H2. Crash safety is a felt need only after a corruption incident; marketing must demonstrate it with a recovery demo and integrity checks.
- H3. The five-agent set is the right scope; Windsurf, Zed, Cline, Gemini CLI and Amp are the next most requested additions, all already present in the skills.sh and Ruler maps.
- H4. VS Code's multi-harness Agents window may reduce the number of distinct CLIs users run, shifting the problem from "five agents" to "three harness config trees in one editor" and partially eroding the premise.

**Unknowns**

- U1. Codex primary docs were blocked (403): exact current skills directories, native skills and MCP management commands, plugin support. Secondary sources agree on `.agents/skills` current and `.codex/skills` legacy.
- U2. Cursor's native skills UI and locations (MCP docs verified; skills docs not fetched).
- U3. Toolbase pricing and current desktop-app status.
- U4. Zurek, Skills Manager and SkillDeck: plugin coverage, crash behaviour, duplicate diagnostics, current versions (SkillDeck data is from February 2026).
- U5. Real traction (downloads, DAU, revenue) for every competitor; star counts are snapshots.
- U6. The year of the Smithery shutdown (the page says "October 31" without a year).
- U7. MCP Registry GA status (README updates dated 2025).
- U8. Claude Code `/skill-doctor` and `skillUsage` counters, evidenced only via Loadout guides.
- U9. SkillMD and mdskills.ai capabilities (search snippets only).
- U10. The exact count of agents reading `~/.agents/skills` per version (the repository says four; Skill Cabinet says six of eight; Atlassian lists five or more; OpenCode docs confirm OpenCode).

---

## 10. Risks and limitations

**Competitive risks**

1. **Fast-follower saturation:** seven GUIs already, and "first desktop GUI" claims are stale. Differentiation windows are short.
2. **Native absorption:** the VS Code Customizations editor with marketplace and multi-harness, Claude `/doctor` and synced skills, and Cursor Customize keep raising the free floor.
3. **Distribution lock-in:** the skills.sh telemetry leaderboard, lockfile and audits create network effects Agent Hub cannot replicate.
4. **Price pressure:** five free MIT alternatives and a $19 anchor; registries pivoting to platforms suggests weak standalone monetisation.
5. **Format churn:** the OpenCode v1/v2 split, the Codex directory migration, and the Continue, Roo, Tabnine and Antigravity upheavals can break a compatibility map with every release. Rulesync's deprecation notes are the evidence trail.
6. **Cloud-managed sources:** claude.ai-synced skills overwrite local edits; Copilot Global and OpenCode Console share config server-side. A local-only manager that edits these zones can cause data loss or be bypassed.
7. **Naming collision:** "AgentHub" is already taken on GitHub by a same-category app; the term is generic, which weakens SEO and trademark position.

**Research limitations**

- The web-search API was unavailable (HTTP 403 on all attempts); discovery used DuckDuckGo HTML, which introduces ranking bias and likely missed tools, especially non-English, Windows/Linux and very recent launches.
- Codex primary docs were blocked (403); Cursor skills docs and several competitor repositories were not fetched; some claims rest on vendor landing pages or a February 2026 blog post that may be stale.
- No hands-on testing: "safe writes", crash behaviour and agent-coverage claims are vendor claims, not verified behaviour.
- Install and star counts are point-in-time, telemetry-based and unaudited.
- The MCP Registry README and some sources carry 2025 dates; current state may differ.
- The repository's own compatibility claim (four agents read `~/.agents/skills`) conflicts with external sources; treat the internal map as needing re-verification too.

---

## 11. Recommended next market investigations

1. **Hands-on teardown of the top four** (Zurek, Skill Cabinet, Loadout, SkillDeck): verify block-scoped versus atomic writes, crash recovery, plugin coverage, duplicate diagnostics; build the verified matrix the positioning depends on.
2. **Close primary-source gaps with a real browser session:** developers.openai.com Codex skills and MCP docs, Cursor skills docs, and skills.sh `docs/agents.md` plus `/audits`.
3. **Re-verify the compatibility map per agent version** (especially who reads `~/.agents/skills` and `~/.claude/skills` today) and make it a tested, versioned artifact — sources already disagree.
4. **Traction tracking over 4–8 weeks:** stars, releases and issues for the six GUI repositories; Skill Cabinet's version cadence and public posts as the paid-demand signal; skills.sh leaderboard movement.
5. **Lockfile interop spike:** read `skills-lock.json` v2 `computedHash` (public test vectors) and surface drift, modified and renamed skills; evaluate `import { installSkills } from 'skills'` as an install engine instead of a bespoke one.
6. **Watch native roadmaps:** the VS Code Agent Customizations editor and Local-harness removal (February 2027), Claude `/doctor` and `/skill-doctor` evolution, Cursor team marketplaces — decide quarterly which features are being absorbed.
7. **Pricing test:** the $19 anchor versus free OSS; probe willingness to pay for crash-safety guarantees, usage analytics and cross-agent plugin management specifically.
8. **Adjacent-agent demand:** count requests and issues for Windsurf, Zed, Cline, Gemini CLI, Amp, Goose and Antigravity in competitor repositories to prioritise agent six and beyond.
9. **Registry and trust angle:** assess SkillMD, mdskills.ai and skills.sh audits; a _local_ security and drift audit of installed skills is an underserved complement to registry-level audits.
10. **Naming and SEO check** on "Agent Hub" versus Andy-usa/AgentHub and the generic term; consider a distinctive brand before launch. Loadout's guide-based SEO (ranking for "where are Codex skills stored") is a proven content-distribution playbook worth copying.

---

## 12. Sources

All accessed **2026-11-23**. Type: **P** primary (vendor, repository, documentation), **S** secondary, **D** discovery.

| ID  | Title (as published)                                                                                                      | URL                                                                                                                                   | Type              | Confidence                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------- |
| S1  | rulesync — "A Utility CLI for AI Coding Agents" (GitHub README)                                                           | https://github.com/dyoshikawa/rulesync                                                                                                | P                 | High                                                                 |
| S2  | Ruler: Centralise Your AI Coding Assistant Instructions (GitHub README)                                                   | https://github.com/intellectronica/ruler                                                                                              | P                 | High                                                                 |
| S3  | skills — "The CLI for the open agent skills ecosystem" (GitHub README)                                                    | https://raw.githubusercontent.com/vercel-labs/skills/main/README.md                                                                   | P                 | High                                                                 |
| S4  | Skills — The Open Agent Skills Ecosystem (homepage and CLI reference)                                                     | https://skills.sh · https://skills.sh/docs/cli                                                                                        | P                 | High (counts are vendor telemetry)                                   |
| S5  | Zurek — "One home for every MCP, skill & agent."                                                                          | https://zurek.app/                                                                                                                    | P                 | High for claims; behaviour untested                                  |
| S6  | Skill Cabinet — "Find agent skills on your Mac…"                                                                          | https://flaviocopes.com/apps/skill-cabinet/                                                                                           | P                 | High for claims; behaviour untested                                  |
| S7  | Loadout — "A Mac app for your assistant config" (and guides)                                                              | https://loadout.migsilva.dev/                                                                                                         | P                 | High for claims; internal directory inconsistency noted              |
| S8  | I Built a Native macOS App to Manage AI Code Agent Skills — Here's Why (crossoverJie, DEV, 17 February)                   | https://dev.to/crossoverjie/i-built-a-native-macos-app-to-manage-ai-code-agent-skills-heres-why-51b4                                  | P (author), dated | Medium (February 2026 snapshot)                                      |
| S9  | Skills Manager — "One place for all your agent skills"                                                                    | https://www.gtdstudy.com/skills-manager/                                                                                              | P                 | High for claims                                                      |
| S10 | MCP Orchestrator — "One central place to manage MCP servers and Agent Skills"                                             | https://mcporchestrator.app/                                                                                                          | P                 | High for claims; beta                                                |
| S11 | AgentHub — "Native macOS app to manage AI coding agent resources…" (GitHub README)                                        | https://github.com/Andy-usa/AgentHub                                                                                                  | P                 | High (existence and scope); maturity very low                        |
| S12 | Extend Claude with skills (Claude Code docs)                                                                              | https://code.claude.com/docs/en/skills                                                                                                | P                 | High (page truncated around line 421 of 1268; later sections unread) |
| S13 | Skills (OpenCode docs)                                                                                                    | https://opencode.ai/docs/skills/                                                                                                      | P                 | High                                                                 |
| S14 | Model Context Protocol (MCP) — Cursor docs                                                                                | https://cursor.com/docs/context/mcp                                                                                                   | P                 | High                                                                 |
| S15 | Add and use MCP servers in VS Code (dated 2026-11-18)                                                                     | https://code.visualstudio.com/docs/agent-customization/mcp-servers                                                                    | P                 | High                                                                 |
| S16 | Use Agent Skills in VS Code (dated 2026-11-18)                                                                            | https://code.visualstudio.com/docs/agent-customization/agent-skills                                                                   | P                 | High                                                                 |
| S17 | Smithery — "Give agents more agency" (shutdown banner; now part of Arcade)                                                | https://smithery.ai                                                                                                                   | P                 | High for the banner; year of 31 October unconfirmed                  |
| S18 | Docker MCP Catalog and Toolkit (Docker docs)                                                                              | https://docs.docker.com/ai/mcp-catalog-and-toolkit/                                                                                   | P                 | High                                                                 |
| S19 | MCPM — The Modern MCP Server Manager                                                                                      | https://mcpm.sh                                                                                                                       | P                 | High                                                                 |
| S20 | Toolbase — "Manage any MCP Connector"                                                                                     | https://gettoolbase.ai                                                                                                                | P                 | Medium (marketing; pricing unverified)                               |
| S21 | MCP Registry (GitHub README; updates dated September and October 2025)                                                    | https://raw.githubusercontent.com/modelcontextprotocol/registry/main/README.md                                                        | P                 | High for stated facts; possibly stale                                |
| S22 | Discovery results: "Agent skills — developer.atlassian.com" (TWG CLI) and "Where Codex CLI skills are stored — Loadout"   | https://developer.atlassian.com/cloud/twg-cli/agents/skills/ · https://loadout.migsilva.dev/guides/where-are-codex-cli-skills-stored/ | S (snippets)      | Medium (full pages not fetched)                                      |
| S23 | Discovery results: SkillMD documentation; mdskills.ai docs                                                                | https://skillmd.com/docs · https://www.mdskills.ai/docs                                                                               | D (snippets)      | Low                                                                  |
| S24 | Agent Skills Overview                                                                                                     | https://agentskills.io                                                                                                                | P                 | High                                                                 |
| S25 | DuckDuckGo HTML search (discovery query: "macOS GUI app manage agent skills SKILL.md MCP servers multiple coding agents") | https://html.duckduckgo.com/html/?q=macOS+GUI+app+manage+agent+skills+SKILL.md+MCP+servers+multiple+coding+agents                     | D                 | n/a (discovery only)                                                 |

**Failed or blocked sources (reported, not silently dropped):** the configured web-search API (HTTP 403 on all queries); `https://developers.openai.com/codex/skills/` (redirect to 403); `https://raw.githubusercontent.com/openai/codex/main/docs/skills.md` (stub pointing to the blocked page); cursor.com (first attempt timed out, succeeded on retry).
