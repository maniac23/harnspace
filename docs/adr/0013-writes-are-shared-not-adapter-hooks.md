# Installing a skill is the write path, not an adapter hook

Status: accepted

[`adapters.md`](../architecture/adapters.md) listed `validateSkill` and `installSkill` as codec hooks, required exactly when `capabilities.skill === 'read+write'`. The write path built in M3 installs and removes a skill by planning, backing it up, staging a sibling and renaming it into place. No adapter code participates, and no descriptor can implement the hooks the document described without restating that sequence per agent.

A writable agent therefore declares `capabilities.skill: 'read+write'` and exactly one native skill source, which is the install target (rule 5); the shared write path does the rest. `adapters.md`'s hook type no longer lists `validateSkill` or `installSkill`.

This is the decision [`write-path.md`](../architecture/write-path.md)'s five principles already force: the plan is immutable and execution consumes it unchanged. A per-adapter installer would either duplicate the executor or bypass the journal, backup and verification that make a write reversible.

## Considered options

- **Keep the hooks as optional no-ops.** A contract with no implementer invites a second writer that skips the journal, and the registry would assert a capability against code that does nothing.
- **Implement them per agent.** The three writers would each carry the same plan/backup/stage/rename sequence; every future write-path fix would need three edits, and the copies would drift.
- **Give installs their own channel per agent.** More of the same, and a wider bridge than `writes:previewInstall`/`writes:execute` already defines.

## Consequences

- `admits` stays the single source of affordances: a read-only agent cannot offer install or remove because it cannot claim the capability, not because a screen checks an agent id.
- A format that genuinely needs a pre-write validation gets one shared step in the plan, or a hook added to `adapters.md` with its own ADR; #38's "validated against its own format" is that decision, not a second executor.
- The descriptor's one native skill source is load-bearing. The schema already refuses a writable agent with zero or two of them.
- **No pre-write validation was needed for Claude Code (#38).** Its format is a directory containing `SKILL.md`, with every frontmatter field optional and the folder name unconstrained — exactly what the shared copy already writes. The follow-up scan runs the adapter's Claude Code codec, which reports the result as parsed or Broken; the agent's own command loading the directory is the real-install check, kept separate from what the app believes.
- **Nor for Codex (#39).** Its native source is the neutral `~/.agents/skills`, and its format is the same directory with `name` and `description` required. The plan copies the chosen source unchanged; a source missing either field lands on disk and the follow-up scan reports it Broken, which is the same fact the preview would have had to invent a second rule for. The neutral directory's four Installations are the scan's ordinary attribution, not a write-path special case.
