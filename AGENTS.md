## Agent skills

### Issue tracker

Issues live as GitHub issues in `maniac23/agent-hub`, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five canonical triage roles, label strings equal to role names. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the root, decisions in `docs/adr/`. See `docs/agents/domain.md`.

### Architecture contracts

`docs/architecture/*.md` are normative over issue summaries. Before touching a table, channel, log event, or launch step, read its owner doc and that doc's "tests this document requires" list.

### Verification

Green is `pnpm check`: format, lint, typecheck, unit and packaged e2e. The pre-commit hook and CI run the same pieces, so run the one command rather than assembling a subset of them.

### UI components

Every `components/ui` component comes from the shadcn-vue registry and is patched to this repo's rules. Read `docs/design/components.md` before adding or editing one.

### Parallel work

`pnpm worktree <branch>` creates `../agent-hub-<branch>` on a new branch from `main` and links this checkout's `node_modules` into it, so a second agent can run its own tests without a second install. It stays outside the repo because the test and lint walks start at the repo root.
