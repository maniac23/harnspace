# A skill entry that is a link is read through

Status: accepted

Skill folders are often filled with links: on this Mac 37 entries in `~/.claude/skills` are links to `~/.agents/skills`, and Claude Code and Codex both document that an entry may be a symlink to a folder elsewhere. The scan refused to follow a link out of its source, so the 33 that resolve were reported Broken, and the same skill was Broken for Claude Code and for Cursor, which reads that folder as a compatibility source. A skill entry that is a link to a folder is therefore read wherever it points, and its status comes from the files it reaches.

A link that resolves nowhere — missing target or loop, at any depth — is not silently skipped: it is Broken under the new code `unresolvable-symlink`, so a dead link can be found and removed. Inside a skill, a link is still refused when it leaves the directory the skill really sits in; a skill reached through a link is judged where it really is, so the linked copy and the real copy agree.

## Considered options

- **Keep refusing.** Safe, and wrong for a common layout: the agents load these skills, and Harnspace called them broken.
- **Follow only into known Sources, or only inside the home root.** Tighter, but a skill's status would then depend on which folder it happens to sit in.
- **Do not follow, but stop calling it Broken.** The entry would then vanish from the agent that loads it, which is worse than a label.
- **Follow links inside a skill too.** The scan would read and list files anywhere on disk as part of a skill, and a copy from that skill would reach through the same links into directories that have nothing to do with it.

## Consequences

- `adapters.md`'s closed taxonomy gains `unresolvable-symlink`, and `escaping-symlink` narrows to a link inside a skill.
- Installing from a linked installation copies the referent's files into a real folder; the target is never a link. Remove still deletes the link alone.
- A linked installation keeps its own path and its own hash, which is the link text. A folder Harnspace installed that the user replaces with a link is Drifted, as any other edit is.
- The glossary gains **Linked installation**. There is no new status and no new filter.
