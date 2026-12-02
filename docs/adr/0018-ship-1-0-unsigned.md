# Ship 1.0 unsigned

Status: accepted

Harnspace 1.0.0 is a direct-download arm64 DMG from a GitHub release. Signing
and notarisation require an Apple Developer Program membership, a Developer ID
Application certificate, the hardened runtime, a notarisation upload whose
review can take from minutes to days, and stapling the ticket to the app and
the DMG. No such account or identity exists, and none of the product's
acceptance criteria depend on one.

The decision:

- **1.0 ships unsigned.** `mac.identity` stays `null`. There is no Developer
  ID, no hardened runtime, no entitlements file and no notarisation. Whatever
  ad-hoc signature the toolchain leaves is not a trust signal and is never
  presented as one.
- **Gatekeeper's block is an expected step, documented once.** A DMG
  downloaded through a browser carries the quarantine attribute, so the first
  launch is refused with "Apple could not verify “Harnspace” is free of
  malware". The person opens **System Settings → Privacy & Security**, scrolls
  to Security, clicks **Open Anyway**, authenticates, and confirms **Open**.
  The step is needed once per downloaded copy, not once per launch.
- **The release page carries the step and the checksum.** The release body will
  state that the app is unsigned, give the exact Gatekeeper step, note that the
  build is arm64 only, and include the `shasum -a 256` command
  ([#134](https://github.com/maniac23/harnspace/issues/134)). The README will
  state the same before the download link
  ([#139](https://github.com/maniac23/harnspace/issues/139)).
- **The source and the digest are the trust path.** At release the repository
  is public, the DMG is checked against a published SHA-256, and the app makes
  no network request of its own. About, the release and the repository agree on
  the version and the MIT licence.
- **The evidence is a real download on a clean account.** A locally built DMG
  has no quarantine and proves nothing. The gate opens the published asset on a
  Mac that has never seen the app, using only the documented step.

## Considered options

- **Developer ID signing and notarisation.** The conventional path, and the
  one the audit assumed. It costs a $99-a-year membership and an enrolment
  wait, requires an identity and credentials in CI, and adds a wait to every
  release before 1.0 exists at all. None of the app's product criteria require
  it, so it is deferred rather than pretended to be done.
- **Ad-hoc sign only and tell people to right-click Open.** macOS 15 removed
  that bypass for unsigned apps, so the document would describe a step that no
  longer works.
- **Homebrew as the distribution channel.** A cask still downloads a
  quarantined unsigned bundle, and a second channel is out of scope for 1.0.
- **Hold 1.0 until an identity is available.** It delays a working release for
  a trust signal that the public source, the published digest and one
  documented step substitute for at this scale.

## Consequences

- A downloaded build is rejected by `spctl` and carries no Developer ID
  signature. That is expected; it is not a damaged file and must not be
  described as one.
- Reversing the decision is one coordinated change: enrol in the Apple
  Developer Program, create a Developer ID Application certificate, set
  `mac.identity`, enable the hardened runtime, add the minimum entitlements
  (none are known to be needed; the unpacked `.node` is covered by the deep
  signature), add notarisation with the Apple ID/team ID/app-specific password
  or API key in CI, and staple both the app and the DMG. Verify with
  `spctl --assess --type execute` and `stapler validate` on a clean account.
- The same change removes the Gatekeeper step and the unsigned note from the
  release body and README, and returns the gate's first acceptance item to
  "signed, notarised, stapled DMG opens without a bypass".
- This record decides signing only. There is still no in-app updater, and the
  app stays offline ([ADR-0005](0005-diagnose-from-a-local-log-file.md)).
- The repository's public flip and naming are [#140](https://github.com/maniac23/harnspace/issues/140);
  this record does not change them.
