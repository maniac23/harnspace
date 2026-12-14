# Harnspace

A macOS desktop app for discovering, configuring, and installing the resources AI coding agents use. The filesystem is the source of truth; Harnspace observes it and, for a narrow set of operations, edits it.

## Language

**Agent**:
A coding agent whose resources Harnspace can discover and, for some, modify.
_Avoid_: tool, client, target, integration, provider

**Agent availability**:
Whether an agent's own directory exists on this Mac: available or not available. An agent may have more than one such directory. Availability is a live directory probe taken at every state composition, not a result remembered from a scan; a scan that has not observed the agent says nothing about whether its folder exists.
_Avoid_: detected, present, installed (reserve "Detected" for an installation status)

**Adapter**:
The per-agent descriptor and codecs that tell Harnspace where an agent keeps each kind of resource and how to read or write it.
_Avoid_: driver, connector, integration

**Adapter descriptor**:
The data half of an adapter: where one agent keeps each kind of resource, and which kinds Harnspace may read or write.
_Avoid_: config, manifest, metadata

**Adapter codec**:
The code half of an adapter: how one agent's files become Resources. A writable skill is installed and removed by the shared write path, not by a codec.
_Avoid_: parser, reader, loader

**Writable agent**:
An agent whose adapter supports skill install and remove; the others are read-only.
_Avoid_: supported agent, write-enabled, managed agent

**Capability**:
Whether Harnspace may read, or read and write, one kind of resource for one agent.
_Avoid_: permission, feature, support

**Resource**:
A unit of agent capability that lives on disk and has a kind: skill, plugin, or MCP server.
_Avoid_: asset, artifact, extension, item, package

**Source**:
One location an agent reads one kind of resource from, and whether it is the agent's own or a compatibility location.
_Avoid_: directory, path, root

**Skill**:
A named unit of agent instructions described by frontmatter; usually a directory containing a `SKILL.md`, and in OpenCode's case sometimes a single Markdown file. Harnspace installs only the directory form, and removes and restores either form.
_Avoid_: capability, prompt, command

**Skill rules**:
The manifest fields one agent requires of a skill, and whether its frontmatter `name` must match the folder or be lowercase and short. The scan and the install preview ask the same per-agent rules before either calls a source valid.
_Avoid_: validation, schema

**Plugin**:
A distributable bundle of skills, commands, agents, hooks, and MCP servers, described by a manifest.
_Avoid_: package, extension, add-on

**MCP server**:
An external process or endpoint an agent connects to over the Model Context Protocol. Harnspace never proves that two agents' entries reach the same server, and persists no identity: an entry's name is a label, not an identity.
_Avoid_: tool server, integration, connector

**MCP entry**:
One agent's configuration for one named MCP server, as that agent's own file expresses it.
_Avoid_: server config, connection, integration

**Transport**:
How one agent reaches an MCP entry's server: stdio, http, sse or ws. Agents differ in which they accept, so it is a visible difference rather than an implementation detail.
_Avoid_: protocol, type, connection mode

**Installation**:
The presence of one resource for one agent, found in a source. Agents that share a source report the same files as separate Installations.
_Avoid_: install, copy, entry, record

**Linked installation**:
An Installation whose entry is a symlink to a folder. Harnspace reads it wherever it points and reports the files it reaches, but keeps the link's own path and hashes the link text, so a link and its referent are separate Installations rather than one merged copy.
_Avoid_: alias, shortcut, symlinked skill, follow-through

**Index**:
The derived scan result Harnspace keeps between launches, so the Dashboard has real counts before a rescan finishes. Disposable: clearing the derived row costs rebuild time and nothing else. The SQLite file that holds it is not disposable — it also holds settings and Managed records.
_Avoid_: cache, store, database

**Origin**:
Where a resource came from: a local path, a git URL, or the agent directory it was discovered in.
_Avoid_: source, provenance, provider

**Backup**:
A copy of what a write leaves at its target, taken before the write commits: an install captures the tree it creates, a remove or restore the tree it replaces. It is what a Restore writes back.
_Avoid_: snapshot, archive, checkpoint

**Journal**:
The durable record of a write in flight, holding its paths, expected hashes and — for a remove — every other reader of the deleted path, so that a crash leaves either the old state or the new one.
_Avoid_: log (that is a **Log**), transaction log, WAL, audit trail

**Verified**:
The write reached the `verified` journal state: the executor matched its result against the plan's expected outcome — a SHA-256 tree hash for an install or a writing restore, absence for a remove or the undo of a create. The sheet shows the hash truncated with the full digest one reveal away; a write that recovery rolls forward from `verified` carries the same badge and claim.
_Avoid_: succeeded, complete, done

**Reader**:
Another (agent, source) pair whose source resolves to a path a write touches. A remove journals every other reader of the path it deletes, so a shared directory is never a surprise.
_Avoid_: consumer, dependent, sharer

**Available reader**:
A reader whose agent root directory exists, so it reads the touched path now. Availability is a filesystem fact, independent of whether the scan selected that agent.
_Avoid_: installed reader, current agent

**Potential reader**:
A reader whose descriptor points at the touched path but whose agent root directory is absent. It would read the path once the agent is set up; it reads nothing today.
_Avoid_: missing reader, future agent, not-installed

**Log**:
The app's own record of what it did and what failed, kept on this Mac for diagnosis. Disposable: deleting it costs history and nothing else.
_Avoid_: journal, transaction log, audit trail, activity feed, telemetry

**Diagnostic snapshot**:
The plain-text block Copy diagnostics puts on the clipboard: versions, counts, failed writes and the tail of the log.
_Avoid_: diagnostic report, crash report, bug bundle, export

**Managed record**:
What Harnspace keeps about an Installation it created: where it came from, when, the backup that made it, and the hash its files had. It is what makes an Installation Managed or Drifted, and what resetting the index preserves.
_Avoid_: metadata, entry, tracking row

**Restore**:
Writing a backup's tree back at its target: its files when it has them, absence when it is the undo of a create.
_Avoid_: revert, rollback, recover, undo

**Setup**:
The first-run sequence of disclosure, agent selection, theme choice and initial scan, remembered as completed. Re-runnable, never destructive.
_Avoid_: onboarding, wizard, first-launch experience, permission prompt

**Scan**:
One pass over the selected agents' sources that produces the observed set of resources and installations.
_Avoid_: sync, refresh, index, crawl

**Shadowed**:
An Installation that exists on disk but is not the copy its agent loads, because a higher-precedence source holds the same name.
_Avoid_: duplicate, overridden, hidden

**Preview**:
The computed description of what a write will do, shown before it happens.
_Avoid_: dry run, diff

**Write plan**:
The immutable value behind a Preview: every path, size and hash the write will use. Execution consumes it unchanged.
_Avoid_: payload, job, request, dry run

**Neutral directory**:
A resource directory that several agents read, such as `.agents/skills`.
_Avoid_: shared dir, common dir, global dir

**Home root**:
The one directory every agent path resolves against. Injected at launch, never discovered by the modules that read it; a test passes a fixture root instead of the user's home.
_Avoid_: home dir, user directory, `$HOME`

**Fixture home**:
A throwaway home root under the system temporary directory, holding just the files a test needs. No test reads or writes a real agent directory.
_Avoid_: test dir, sandbox, fake home

## Installation statuses

**Managed**:
An installation Harnspace created and has not seen modified since.

**Detected**:
An installation present on disk that Harnspace did not create.

**Drifted**:
A managed installation whose files changed on disk after the install.

**Broken**:
An installation whose files are unreadable or invalid.
_Avoid_ (all four): installed, unmanaged, modified, corrupt

## Skill status

**Skill status**:
The worst Installation status among a skill's non-shadowed Installations, ordered Broken > Drifted > Managed > Detected. A summary for lists: each agent's Installation remains the fact, so a detail view breaks it down rather than restating the summary.
_Avoid_: overall status, aggregate status, health

## Design system

**Design system**:
The project's single source of visual truth: values, components, and the rules they obey. Normative — where a screen and the design system disagree, the design system is right.
_Avoid_: visual language (the prose document it supersedes), style guide, UI kit, theme

**Rail**:
The sidebar's collapsed form: icon-only navigation, reached from beside the traffic lights, with its restore control on the page header's breadcrumb line.
_Avoid_: mini sidebar, icon bar, collapsed nav, drawer

## Rejected terms

**Library**:
Not a concept in Harnspace. There is no hub-owned copy of resources; installs copy from an origin into an agent directory.
_Avoid_: canonical store, managed repo, registry
