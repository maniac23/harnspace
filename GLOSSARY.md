# Agent Hub

A macOS desktop app for discovering, configuring, and installing the resources AI coding agents use. The filesystem is the source of truth; Agent Hub observes it and, for a narrow set of operations, edits it.

## Language

**Agent**:
A coding agent whose resources Agent Hub can discover and, for some, modify.
_Avoid_: tool, client, target, integration, provider

**Agent availability**:
Whether an agent's directory exists on this Mac: available or not available.
_Avoid_: detected, present, installed (reserve "Detected" for an installation status)

**Adapter**:
The per-agent descriptor and codecs that tell Agent Hub where an agent keeps each kind of resource and how to read or write it.
_Avoid_: driver, connector, integration

**Writable agent**:
An agent whose adapter supports skill install and remove; the others are read-only.
_Avoid_: supported agent, write-enabled, managed agent

**Resource**:
A unit of agent capability that lives on disk and has a kind: skill, plugin, or MCP server.
_Avoid_: asset, artifact, extension, item, package

**Skill**:
A directory containing a `SKILL.md` with YAML frontmatter.
_Avoid_: capability, prompt, command

**Plugin**:
A distributable bundle of skills, commands, agents, hooks, and MCP servers, described by a manifest.
_Avoid_: package, extension, add-on

**MCP server**:
An external process or endpoint an agent connects to over the Model Context Protocol.
_Avoid_: tool server, integration, connector

**Installation**:
The presence of one resource in one agent's directory, carrying a status.
_Avoid_: install, copy, entry, record

**Origin**:
Where a resource came from: a local path, a git URL, or the agent directory it was discovered in.
_Avoid_: source, provenance, provider

**Backup**:
A copy of the paths a write is about to touch, taken immediately before the write.
_Avoid_: snapshot, archive, checkpoint

**Restore**:
Writing a backup's paths back over an installation, replacing what is there now.
_Avoid_: revert, rollback, recover, undo

**Setup**:
The first-run sequence of disclosure, agent selection, theme choice and initial scan, remembered as completed. Re-runnable, never destructive.
_Avoid_: onboarding, wizard, first-launch experience, permission prompt

**Scan**:
One pass over an agent's directories that produces the observed set of installations.
_Avoid_: sync, refresh, index, crawl

**Preview**:
The computed description of what a write will do, shown before it happens.
_Avoid_: dry run, diff

**Neutral directory**:
A resource directory that several agents read, such as `.agents/skills`.
_Avoid_: shared dir, common dir, global dir

## Installation statuses

**Managed**:
An installation Agent Hub created and has not seen modified since.

**Detected**:
An installation present on disk that Agent Hub did not create.

**Drifted**:
A managed installation whose files changed on disk after the install.

**Broken**:
An installation whose files are unreadable or invalid.
_Avoid_ (all four): installed, unmanaged, modified, corrupt

## Rejected terms

**Library**:
Not a concept in Agent Hub. There is no hub-owned copy of resources; installs copy from an origin into an agent directory.
_Avoid_: canonical store, managed repo, registry
