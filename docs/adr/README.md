# Architecture decisions

Each record captures one decision and the reasoning behind it. Read the records that touch the area you are working in; the newest decision wins when two records conflict.

- [0001 — Compatibility directories count as sources](0001-compatibility-sources-count.md)
- [0002 — Serve the renderer from a custom `app://` protocol](0002-renderer-app-protocol.md)
- [0003 — Store the scan result as one value, not as entity tables](0003-index-is-one-value.md)
- [0004 — Mask MCP secrets where they are read](0004-secrets-never-enter-the-view-model.md)
- [0005 — Diagnose from a local log file alone](0005-diagnose-from-a-local-log-file.md)
- [0006 — Put the app version in the app state](0006-app-version-belongs-in-app-state.md)
- [0007 — Name the fixture home `HARNSPACE_HOME`](0007-fixture-home-is-harnspace-home.md)
- [0008 — Parse the state where it is composed](0008-parse-the-state-where-it-is-composed.md)
- [0009 — Vendor-managed packs are not sources](0009-vendor-managed-packs-are-not-sources.md)
- [0010 — Finder junk is not part of a skill](0010-finder-junk-is-not-part-of-a-skill.md)
- [0011 — An empty config file is an empty source](0011-an-empty-config-file-is-an-empty-source.md)
- [0012 — The scan carries what the detail has to print](0012-scan-carries-detail-facts.md)
- [0013 — Installing a skill is the write path, not an adapter hook](0013-writes-are-shared-not-adapter-hooks.md)
- [0014 — Shell chrome: no toolbar, a draggable header, an 88px rail](0014-shell-chrome-rail-header-drag.md)
- [0015 — A plugin's detail is read from its bundle](0015-plugin-detail-reads-the-bundle.md)
- [0016 — A flat skill backs up as the file it is](0016-a-flat-skill-backs-up-as-the-file-it-is.md)
- [0017 — Availability is a live fact, not a scan result](0017-availability-is-a-live-fact.md)
- 0018 — Release signing trade-off (reserved; lands with the packaging change)
- [0019 — The app is Harnspace and the identifier sweep is total](0019-the-app-is-harnspace.md)
- [0020 — The app icon follows the system appearance](0020-the-app-icon-follows-system-appearance.md)
