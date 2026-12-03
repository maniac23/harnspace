# Release 1.0.0: history scan and publish record

This is the record for `v1.0.0` ([#140](https://github.com/maniac23/harnspace/issues/140)). It covers the pre-public history scan, the public flip, the draft release, the clean-account verification and the publish. The signed-off evidence for the gate stays in [`criteria-sweep.md`](criteria-sweep.md), [`round-trip.md`](round-trip.md) and the [ADRs](../adr/README.md); this document does not restate their numbers.

## History scan

Run on 2026-12-03 against every commit reachable from every ref (218 commits) and every blob those commits contain.

**Secrets: none found.** Searched for private-key headers, GitHub, GitLab, AWS, Slack, Stripe, Anthropic and OpenAI token prefixes, Google API keys, JWTs, and credentials embedded in URLs. No `.env`, key, keystore or credential file has ever been tracked. The few secret-shaped strings in tests and scripts (`ghp_example`, `literal-e2e-secret`, `sk-live…`) are fixtures that prove masking and scrubbing; they are not credentials.

**Personal paths.** The maintainer's home path appeared only in evidence documents, never in source, scripts or configuration:

| File                                       | What it recorded                               | Resolution                      |
| ------------------------------------------ | ---------------------------------------------- | ------------------------------- |
| `docs/product-audit/01-technical-audit.md` | the local clone path in the audit's scope line | replaced with "repository root" |
| `docs/product/criteria-sweep.md`           | the real home the sweep ran against            | replaced with `$HOME`           |
| `docs/product/round-trip.md`               | two OpenCode confirmation paths                | replaced with `$HOME`           |

The current tree is clean. Earlier blobs still contain `/Users/maniac`; those paths are not secrets, the username matches the public GitHub account, and rewriting history would change every commit SHA and every evidence reference (`76f9762`, `7c20e16`, `bdfab84`) this record and the gate cite. They are recorded, not rewritten. Test paths such as `/Users/fixture` and `/Users/ana` are fake.

**Commit metadata.** Every commit carries `tukaym@gmail.com`. It is the maintainer's commit identity, not a secret; changing it is the same history rewrite and is accepted as-is.

## Public flip

`maniac23/agent-hub` becomes `maniac23/harnspace`, public, with the description and homepage from `package.json`.

```sh
gh repo edit maniac23/agent-hub \
  --visibility public --accept-visibility-change-consequences \
  --description "Inventory of skills, plugins and MCP servers across the coding agents on one Mac." \
  --homepage "https://github.com/maniac23/harnspace"
gh repo rename harnspace --repo maniac23/agent-hub
git remote set-url origin https://github.com/maniac23/harnspace.git
```

GitHub redirects the old repository URL; the local remote still needs the one update. MIT is already detected from `LICENSE`, and the only surviving `AgentHub` mentions are the frozen audit's historical competitor note and [ADR-0019](../adr/0019-the-app-is-harnspace.md), which exist to record the collision, not repeat it.

## Tag and draft

```sh
git tag -a v1.0.0 -m "Harnspace 1.0.0"
git push origin v1.0.0
```

The `release` workflow fails if the tag and `package.json` differ, runs the same `pnpm check` as `main`, builds the arm64 DMG, writes its `.sha256`, and creates a **draft** release with both attached. `workflow_dispatch` is the dry run: it builds and uploads the artifact without creating a release.

## Clean-account verification

A locally built DMG has no quarantine attribute and proves nothing. The gate needs a real browser download opened on a Mac that has never seen the app:

1. Sign in to GitHub in a browser and download the draft's `Harnspace-1.0.0-arm64.dmg` and its `.sha256`.
2. On the clean Mac, create a throwaway **standard** user (one minute of administrator access), sign in, and complete the steps in the release body and [ADR-0018](../adr/0018-ship-1-0-unsigned.md): drag to Applications, then **System Settings → Privacy & Security → Open Anyway**.
3. Confirm the app opens, and that `shasum -a 256` matches the published `.sha256`.
4. Record the result here and in [#126](https://github.com/maniac23/harnspace/issues/126).

## Publish

```sh
gh release edit v1.0.0 --draft=false
gh release view v1.0.0 --json assets,tagName,isDraft
```

Then confirm the published asset's digest:

```sh
curl -L -o /tmp/Harnspace-1.0.0-arm64.dmg \
  https://github.com/maniac23/harnspace/releases/download/v1.0.0/Harnspace-1.0.0-arm64.dmg
shasum -a 256 /tmp/Harnspace-1.0.0-arm64.dmg
```

The output must equal the `Harnspace-1.0.0-arm64.dmg.sha256` asset. Only then does the release gate close: post the evidence links on #126, mark #128 done, and close #140.
