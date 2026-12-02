# Compatibility directories count as sources

Status: accepted

Harnspace claims to show every skill across five agents, but Cursor, OpenCode and Copilot load skills from other agents' directories as well as their own — `~/.claude/skills` and `~/.agents/skills` among them. A source model listing only native directories would misreport three of the five agents, so every location an agent actually reads is a Source, tagged `native` or `compat`, and an Installation is per agent rather than per directory. See [`docs/architecture/adapters.md`](../architecture/adapters.md).

## Considered options

- **Native sources only.** A smaller blast radius on removal, but the inventory would lie about Cursor and Copilot — the one thing the product promises.
- **Compat sources behind a separate "also read by" surface.** The same data, a second presentation, and a second place for attribution to disagree with itself.
- **Attributing a shared directory to a single owning agent.** Not foreclosed: the MVP attributes a shared path to every agent that loads it, and a stricter rule is #4's to make.

## Consequences

- One install into `~/.claude/skills` is one Managed Installation for Claude Code and three Detected Installations for OpenCode, Cursor and Copilot, over one set of files.
- Removing that Managed Installation deletes files the other three agents were reading. The removal preview — every path, every other reader — is the entire safety story, so it is load-bearing rather than a nicety.
- Removal requires a write capability, so Cursor and Copilot Installations are Reveal-only; their files still disappear when a writable agent removes a shared Installation.
- A stricter attribution rule in #4 would change the counts, not this contract.
