# The app icon follows the system appearance

Status: accepted

Since macOS 26 beta 4 the system no longer generates a dark variant for a legacy `.icns` icon. An app that ships only `icon.icns` keeps a bright tile in a dark Dock and in Finder, which makes the app look like it ignored the user's appearance. Issue #131 asks for light, dark and tinted variants without adding Icon Composer to the toolchain.

A classic `AppIcon.appiconset` cannot carry those variants on macOS. `actool` accepts only the light slot; entries marked with a `luminosity` appearance are reported as unassigned children and are silently dropped from the compiled catalog. The Icon Composer `.icon` bundle is the format that does support them, and `actool` compiles it without Icon Composer's application. The decision:

- **The appearance-aware source is `build/AppIcon.icon/`.** It holds one transparent glyph per appearance and an `icon.json` that specialises the image by `appearance`; the glyph has no body plate because macOS supplies the plate for light, dark and tinted itself.
- **`build/Assets.car` is committed.** `pnpm icon` compiles the bundle once with `xcrun actool` and copies the catalog into `build/`. A normal `pnpm build` and CI consume the committed file and need no Xcode. Regeneration is the only step that needs Xcode 26 or later; Icon Composer is never a dependency.
- **electron-builder injects the catalog.** It has no asset-catalog option, so `extraResources` copies `build/Assets.car` into `Contents/Resources` and `mac.extendInfo` sets `CFBundleIconName: AppIcon`.
- **The legacy `.icns` stays.** `build/icon.svg` remains the master for `build/icon.icns`, which macOS 13–15 read and which the DMG uses as its volume icon. `mac.icon` and `dmg.icon` still point at it.
- **The packaged e2e asserts both artefacts and their variants.** It checks that `Contents/Resources/icon.icns` and `Contents/Resources/Assets.car` exist and are non-empty, that `CFBundleIconName` is `AppIcon`, and that the catalog carries Aqua, DarkAqua and Tintable renditions.

## Considered options

- **A hand-authored `AppIcon.appiconset`.** The issue's first suggestion, but `actool` on this toolchain assigns only the light entries and reports every dark or tinted child as unassigned. Shipping it would silently lose the variants.
- **Swap the Dock icon from `nativeTheme` with `app.dock.setIcon()`.** This was the issue's documented fallback. It covers the Dock only, leaves Finder and the DMG on the legacy icon, and has to re-run on every appearance change. The catalog is the platform mechanism and covers all three surfaces.
- **Depend on Icon Composer to generate the catalog during the build.** Icon Composer ships inside Xcode, but requiring its application in the build would make every contributor and CI job install one to package an app. The bundle format is JSON and SVG, so it can be authored and committed by hand.
- **Keep the legacy icon only.** That is the defect the issue reports: no dark or tinted variant on macOS 26+.

## Consequences

- [`icons.md`](../design/icons.md) owns the two sources and the regeneration flow; `build/icon.svg` is no longer described as the only master.
- `scripts/icon.mjs` builds both outputs. It fails if `actool` writes no catalog or does not name it `AppIcon`, because the tool otherwise exits 0 with no output when `--include-all-app-icons` is missing. The catalog targets deployment 11.0, as the issue specifies, while the app itself requires macOS 13.
- The catalog requires a transparent glyph: the system's plate is the icon's body. Editing the glyph must not reintroduce the legacy pre-rounded square.
- `build/Assets.car` joins `build/icon.icns` as committed generated output. `build/icon.iconset/` stays ignored. `actool` embeds identifiers, so regeneration rewrites the binary even when the artwork is unchanged.
- The DMG volume icon is still the legacy `.icns`, so it does not follow dark or tinted appearance. That surface is outside what an app asset catalog reaches.
- The app's supported floor is macOS 13 (Electron 45), so the `11–15` fallback range in the issue is really 13–15. macOS before 26 keeps the legacy `.icns` as its icon source.
