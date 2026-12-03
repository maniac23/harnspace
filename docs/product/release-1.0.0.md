# Release 1.0.0: history scan and publish record

This is the record for `v1.0.0` ([#140](https://github.com/maniac23/harnspace/issues/140)). It covers the pre-public history scan and the procedure that flips, tags, verifies and publishes the release. The clean-account result and the publish evidence are appended when they land. The signed-off evidence for the gate stays in [`criteria-sweep.md`](criteria-sweep.md), [`round-trip.md`](round-trip.md) and the [ADRs](../adr/README.md); this document does not restate their numbers.

## History scan

Run on 2026-12-03 against every commit reachable from every ref — 218 at the time, before this record's own commit — and every blob those commits contain.

**Secrets: none found.** Searched for private-key headers, GitHub, GitLab, AWS, Slack, Stripe, Anthropic and OpenAI token prefixes, Google API keys, JWTs, and credentials embedded in URLs. No `.env`, key, keystore or credential file has ever been tracked. The few secret-shaped strings in tests and scripts (`ghp_example`, `literal-e2e-secret`, `sk-live…`) are fixtures that prove masking and scrubbing; they are not credentials.

**Personal paths.** The maintainer's home path appeared only in evidence documents, never in source, scripts or configuration:

| File                                       | What it recorded                               | Resolution                      |
| ------------------------------------------ | ---------------------------------------------- | ------------------------------- |
| `docs/product-audit/01-technical-audit.md` | the local clone path in the audit's scope line | replaced with "repository root" |
| `docs/product/criteria-sweep.md`           | the real home the sweep ran against            | replaced with `$HOME`           |
| `docs/product/round-trip.md`               | two OpenCode confirmation paths                | replaced with `$HOME`           |

Apart from this record, the current tree no longer contains the path. Earlier blobs still contain `/Users/maniac`; those paths are not secrets — they reveal only a local account name — and rewriting history would change every commit SHA and every evidence reference (`76f9762`, `7c20e16`, `bdfab84`) this record and the gate cite. They are recorded, not rewritten. Test paths such as `/Users/fixture` and `/Users/ana` are fake.

**Commit metadata.** 215 of 219 commits carry the maintainer's personal email address; the four Dependabot commits use the bot's noreply address. It is commit metadata, not a secret; changing it is the same history rewrite and is accepted as-is.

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

GitHub redirects the old repository URL; the local remote still needs the one update. MIT is already detected from `LICENSE`. The old name survives only in the frozen audit and [ADR-0019](../adr/0019-the-app-is-harnspace.md), where it records the history and the collision rather than naming the product.

## Tag and draft

```sh
git tag -a v1.0.0 -m "Harnspace 1.0.0"
git push origin v1.0.0
```

The `release` workflow fails if the tag and `package.json` differ, runs the same `pnpm check` as `main`, builds the arm64 DMG, writes its `.sha256`, and creates a **draft** release with both attached. `workflow_dispatch` is the dry run: it builds and uploads the artifact without creating a release.

## Clean-account verification

A locally built DMG has no quarantine attribute and proves nothing. The gate needs a real browser download opened on a Mac that has never seen the app:

1. On the clean Mac, create a throwaway **standard** user (one minute of administrator access) and sign in to GitHub in a browser.
2. Download the draft's `Harnspace-1.0.0-arm64.dmg` and its `.sha256`, then follow the Install and Verify steps in the release body (also in [ADR-0018](../adr/0018-ship-1-0-unsigned.md)).
3. Record the result here and in [#126](https://github.com/maniac23/harnspace/issues/126).

### Finding: the first draft was reported as damaged

The first draft was built with `mac.identity: null`. That leaves Electron's
linker signature on the executable without binding `Info.plist` or sealing the
bundle's resources, so the downloaded app failed `codesign --verify` with
"code has no resources but signature indicates they must be present" and macOS
reported it as **damaged** instead of offering Open Anyway.

The build now uses `identity: '-'` and `hardenedRuntime: false`. A local
quarantine-simulated copy passes `codesign --verify --deep --strict` and
satisfies its designated requirement. The rebuild was the asset used for the
clean-account proof.

### Result

On 2026-12-03 a throwaway standard user on a Mac that had never seen the app
downloaded the rebuilt draft through a browser. The `.sha256` matched
(`Harnspace-1.0.0-arm64.dmg: OK`), the documented Open Anyway step cleared
macOS's first-launch block, and the app opened. The first draft's "damaged"
report did not recur.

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

### Published

Published on 2026-12-03: [v1.0.0](https://github.com/maniac23/harnspace/releases/tag/v1.0.0).
A fresh download of the published pair verified
`Harnspace-1.0.0-arm64.dmg: OK`; the asset is 143,266,560 bytes with digest
`sha256:f9925e007c56f0323d84e532ba3112837e4b6f90cc2e4f93b81670b2547b55bc`.
The release workflow is [run 47071749248](https://github.com/maniac23/harnspace/actions/runs/47071749248);
main's check is [run 47071743971](https://github.com/maniac23/harnspace/actions/runs/47071743971).
