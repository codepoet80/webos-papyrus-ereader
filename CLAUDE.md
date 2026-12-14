# Papyrus - WebOS ePub Reader

## Project Overview

**Papyrus** (`com.palm.codepoet.papyrus`) is an open-source ePub reader for webOS, created by merging:
1. **Kindle Beta app** (`com.palm.app.kindle`) - Beautiful Enyo-based UI
2. **pReader app** (`com.mhwsoft.preader`) - Working pure-JavaScript ePub engine

The result is a fully functional e-reader for the HP TouchPad and other webOS devices, and also runs as a PWA on iOS Safari and modern desktop browsers.

---

## Current Status: COMMUNITY BETA

The app is fully functional and ready for community testing.

### Working Features
- Library grid/list view with book covers
- Smart file import: auto-detects filemgr service for reliable file scanning
- Multi-select file picker for batch ePub imports
- Import progress indicator ("Importing 1 of 5...") with an ETA and a working Cancel button
- Chapter breaks: each chapter starts on a new page (Settings > Apply chapter breaks, on by default)
- Two-page layout (optional, off by default): two pages side by side on wide landscape screens (Settings > Two-page layout); see fix #35
- Loading spinner when opening books
- Page turns (tap left/right edges of screen)
- Optional volume button page turning (Settings > Volume buttons turn pages)
- Themes (white/sepia/black)
- Font controls (size and typeface)
- Reading position saved and restored
- Bookmarks via dog-ear button
- Table of Contents panel
- Search within book
- Dictionary look-up (Book menu > Define..., then tap a word)
- Discuss in Claude (optional, off by default): Book menu > Discuss in Claude... opens the current page for discussion (webOS: hands off to the Claude Chat app if installed; PWA/desktop: opens claude.ai). Enable via Preferences > Enable AI Features
- Settings persistence
- Page turn animation: page curl on PWA/Android/desktop (two-page mode turns like a real book), quick fade on webOS; off in Basic reading mode
- Auto-skip blank pages
- About dialog with app info
- WOSA Updater integration for update notifications
- PWA install support (iOS Safari, desktop browsers)
- ePub file import working on iOS Safari PWA

### Known Limitations
- Highlights/annotations UI not fully implemented
- Location slider not yet functional
- Some ePubs with unusual structure may not parse correctly (non-conformant media-types, `opf:`-prefixed OPF and oversized inline tags are handled; see fixes #13, #33)
- Very large images may cause layout issues in some books
- **Phone/PWA layout at ~405px is broken** — see Section 11 below for what was tried and what was NOT resolved

---

## Directory Structure

```
/Users/jonwise/Projects/webos-ereader/
├── com.palm.codepoet.papyrus/              # ★ ACTIVE PROJECT
│   ├── app/                                 # Enyo UI components
│   │   ├── Main.js                          # App controller
│   │   ├── reading/
│   │   │   ├── body.js                      # Uses EpubRenderer
│   │   │   └── BookReader.js                # Touch handling, volume keys, loading spinner
│   │   ├── common/
│   │   │   ├── EpubRenderer.js              # ★ Core rendering engine
│   │   │   ├── FileImporter.js              # ePub import handling
│   │   │   └── ImportSession.js             # Import cancellation + step trampoline
│   │   ├── contentContainer/                # Library views
│   │   ├── libraryNavigator/                # Sidebar navigation
│   │   └── panels/                          # Slideout panels (TOC, search)
│   ├── enyo/                                # Enyo 1.0, FETCHED from webos-sdk-redux by build.sh (git-ignored, never edit)
│   ├── enyo-overrides/                      # Papyrus's changes to Enyo: flexbox.js/.css, modern-compat.css
│   ├── src/                                 # Preader engine (ported)
│   │   ├── pdb/EpubReader.js                # ePub parser
│   │   ├── display/PageFitter.js            # Pagination engine
│   │   ├── display/HTMLBook.js              # Book content storage
│   │   ├── MojoCompat.js                    # Mojo API compatibility shim
│   │   └── ...
│   └── appinfo.json
├── tools/                                   # Import regression suite (run-tests.sh)
├── dictionary.php                            # Dictionary proxy (deployed to papyrus.wosa.link)
├── IMPORT-AUDIT.html                        # Import pipeline findings F1-F16
├── IMPORT-REWORK-PLAN.md                    # Phased implementation spec + status
├── com.palm.app.kindle_0.12.50_all/         # Original Kindle (reference)
├── com.mhwsoft.preader_0.8.21_all/          # Original Preader (reference)
├── README.md                                # Public documentation
└── CLAUDE.md                                # This file (dev notes)
```

---

## Quick Start Commands

```bash
# Enyo is not in this repo: build.sh fetches it from webos-sdk-redux (a checkout at
# ../webos-sdk-redux, or PAPYRUS_SDK=...). After cloning, or to run app/ in a browser:
./build.sh enyo               # only fills app/enyo/; no bump, no package

# Bump build number + package webOS .ipk into bin/ (preferred)
cd /Users/jonwise/Projects/webos-papyrus-ereader
./build.sh

# Install and launch after packaging
palm-install bin/com.palm.codepoet.papyrus_*.ipk && palm-launch com.palm.codepoet.papyrus

# View device logs (for debugging)
palm-log -f com.palm.codepoet.papyrus

# Watch just the one-line import summary (see fix #33)
palm-log -f com.palm.codepoet.papyrus | grep -E "IMPORTSTATS|PREFLIGHT"

# webOS caches app code - a Luna restart is REQUIRED after install or you may
# be testing stale bits. Confirm the About dialog shows the new build number.
printf 'initctl restart LunaSysMgr\nexit\n' | novacom open tty://

# Import regression suite - run after ANY change to the import path
./tools/run-tests.sh

# Manual package (skips build number bump; run ./build.sh enyo first)
palm-package -o bin app

# PWA site: bin/papyrus-web/ (sftp its CONTENTS to the server folder) + bin/papyrus-<ver>-v<build>-web.zip
./build.sh web

# Android (Cordova wrapper in cordova-wrapper/; output in bin/)
./build.sh android            # debug APK; `./build.sh all` = webOS + Android + web, one bump
adb install -r bin/papyrus-*-debug.apk
# Debug the WebView: chrome://inspect/#devices while the app is running
```

Android notes: `build.sh android` switches to JDK 17 (sdkman `17.0.13-tem`), copies `app/` → `cordova-wrapper/www/` (drops `serviceworker.js`, injects `cordova.js` before Enyo), sets `versionCode` = build number. App id is `org.webosarchive.papyrus`. `config.xml` deliberately has **no** `allow-navigation` entries so `window.open`/`mailto:` go to the system browser/mail app instead of replacing the app in the WebView. Delete `cordova-wrapper/platforms/` to reset the platform after config/plugin changes.

**Keep screen awake on Android** uses a local plugin, `cordova-wrapper/local-plugins/papyrus-keep-awake` (listed in `package.json`, so `cordova platform add` installs it), which sets `FLAG_KEEP_SCREEN_ON` on the window. `webos-compat.js`'s `setWindowProperties` calls it when `window.PapyrusKeepAwake` exists. Don't go back to `navigator.wakeLock` for the APK: whether the WebView has it depends on the device's WebView version, and the lock is dropped every time the app is hidden. In browsers, the shim requests the web lock again on `visibilitychange`. To check on a device or emulator: `adb shell dumpsys window windows | grep -A5 "Window #.*papyrus"` shows `fl=KEEP_SCREEN_ON` while reading.

**Android releases (F-Droid).** Papyrus is listed in the webOS Archive F-Droid repo (`~/Projects/fdroid-repo`, `metadata/` + `sources/org.webosarchive.papyrus.yml`), which takes `papyrus-*-release.apk` from the newest GitHub release and refuses any APK not signed by the pinned key (SHA-256 `9546873669ad…203b04`, the same key as Lunacy). That key is `~/Projects/Google Play Signing Keys/play-keystore.jks`: PKCS12, alias `upload`. Its password is the **first word** of `keypass` beside it (the whole line doesn't work with `-storepass:file`). Never copy it into this repo. To release:
1. Bump `version` in `app/appinfo.json`. Every build takes the SDK's latest Enyo, so the release ships whatever webos-sdk-redux's `main` has that day (`app/enyo/SDK-SOURCE` names the commit).
   **TouchPad smoke test:** required for the first release on the SDK's Enyo (the next one after 1.7.1); after that, an occasional check, not a release gate. Install the `.ipk`, restart Luna, and check the library, Settings, opening a book, page turns and the Book menu.
2. Write a temporary `build.json` outside the repo (`{"android":{"release":{keystore, storePassword, alias:"upload", password, keystoreType:"pkcs12", packageType:"apk"}}}`). Run `PAPYRUS_BUILD_JSON=<it> ./build.sh all --release`, then delete it. `cordova-wrapper/build.json` is git-ignored as a backstop.
3. `apksigner verify --print-certs` must show the pinned SHA-256.
4. Create a GitHub release attaching the APK, the `.ipk` and the web zip. The notes are the running changelog: append one line, and keep the CRLF line endings the earlier entries use.
5. Publishing to F-Droid happens on the machine holding the repo's own key: `python3 -I fetch-new.py org.webosarchive.papyrus`, then upload `repo/` and `archive/` (see that repo's MAINTAINING.md).

Debug and release builds have different keys, so switching between them on a device means uninstalling first (which loses the library).

`build.sh` first fills `app/enyo/` from the SDK (see "Enyo comes from the SDK" below), then increments the build number in `app/serviceworker.js` (CACHE_NAME) and `app/app/Main.js` (About dialog string) in lockstep, then runs `palm-package`. Anything that ships `app/` needs `app/enyo/` filled first: without it the app is a blank page. So the PWA deploy is `./build.sh web` (or `all`), then sftp the contents of `bin/papyrus-web/` (`app/`, `index.php`, `dictionary.php`, `hero.png`, `meta/1005822/icon.png`) to the server. Don't make the site or the web zip with `git archive` any more: it leaves out `app/enyo/`.

### Enyo comes from the SDK

`app/enyo/` is **not** in git. Every `build.sh` run (or `./build.sh enyo`) fetches webos-sdk-redux's `origin/main` and takes `share/framework/enyo/1.0/framework` from it with `git archive`, so the checkout's own branch and edits don't matter. It keeps `enyo.js`, `build/` and the root `framework_config.json`, and drops `source/`, `lib/` and the unused g11n data (fix #27). `app/enyo/SDK-SOURCE` records the commit. `PAPYRUS_SDK` points at another checkout; `PAPYRUS_SDK_REF` takes another ref (e.g. an SDK branch, to try a framework change before it merges). There is no pin: each release ships the SDK's latest.

**Never edit `app/enyo/`** — the next build replaces it. A fix that belongs to the framework goes to webos-sdk-redux (`lunacy-pending/enyo-1.0/`, see its FRAMEWORKS.md); a Papyrus-only change goes in `app/enyo-overrides/`:
- `flexbox.css` + `flexbox.js` (loaded first in `depends.js`, so after `enyo-build.css/.js`): Enyo's boxes as real CSS flexbox in modern browsers (`display: flex`, `flex-grow`, `justify-content`/`align-items`, no 0px share). It replaces `FlexLayout.flowExtent`, over the SDK's Lunacy `-webkit-box` patches (0003/0004/0006/0010), and wraps `flow`. Skipped where `window.PalmSystem` is set. Whether the SDK should adopt this is open (webOS-SDK-Redux PR #6).
- `modern-compat.css`: border-image rules for Chrome/Safari and Firefox. Linked from `index.html`, **not** `depends.js`: `enyo-build.js` links `enyo-build.css` again while it loads, and a sheet from `depends.js` would land after that copy and start winning rules it loses today. Some of its Chrome/Safari rules may now be redundant with the SDK's patch 0020; the Firefox ones are not.

On webOS the bootstrap uses the device's built-in Enyo (`window.enyoBuiltin`) and never loads `build/enyo-build.js`; only `enyo-build.css`, linked from `index.html`, comes from the bundled copy there.

---

## Key Technical Details

### Page Turn Animation

Page turns are animated unless Basic reading mode is on:
- **Settings > Basic reading mode = ON**: Instant page changes (all platforms)
- **Basic reading mode OFF, capable browser** (PWA, Android, desktop): page curl. See fix #36.
- **Basic reading mode OFF, webOS / no 3D support / OS "reduce motion"**: the original 80ms fade

The animation respects the setting in real-time (no restart needed).

### Volume Button Page Turning

Hardware volume buttons can optionally be used to turn pages while reading:
- **Volume Up**: Next page
- **Volume Down**: Previous page

**To enable**: Settings > Volume buttons turn pages = ON

**Note**: This feature works best when the device audio is muted, otherwise volume change sounds will play.

This is implemented via the `palm://com.palm.keys/audio` service subscription in `BookReader.js`:
- Feature is disabled by default (controlled by `volumeKeyPageTurn` setting)
- Subscription starts when book is ready (`handlePluginReady`) if enabled
- Subscription stops when returning to library (`handleLibrarySelected`)
- Only responds to "down" events (ignores "up" events)
- Automatically hides overlays before turning page

### Blank Page Skipping

The renderer automatically skips blank pages when navigating forward:
- Maximum 5 consecutive blank pages skipped
- Only skips forward (backward navigation shows all pages)
- Blank = page with no visible text content after stripping HTML tags

### Loading Spinner

When opening a book, a loading spinner displays while:
- HTMLBook database is loaded
- PageFitter prepares the first page
- Spinner closes when `handlePluginReady()` fires

### Settings Storage

Settings are stored in `localStorage` under key `ereader_settings`:
```javascript
{
    basicReadingMode: false,    // Disable animations
    currentTheme: 0,            // 0=white, 1=sepia, 2=black
    currentFontType: 0,         // 0=Georgia, 1=Verdana
    currentFontSize: 18,        // 14, 18, 22, or 26
    currentContentView: "...",  // Grid or list view
    currentContentSort: "...",  // Sort order
    currentBook: {...},         // Last opened book
    currentAppView: "library",  // Current view
    volumeKeyPageTurn: false,   // Volume keys turn pages (webOS)
    keepScreenOnReading: false, // Prevent display sleep while reading
    enableAIFeatures: false,    // AI handoff features
    twoPageLayout: false,       // Two-page spread on wide landscape screens (not synced)
    syncEnabled: false,         // Sync master switch
    syncMode: "webdav",         // "webdav" | "account" (webOS Account cloud storage)
    syncUrl: "",                // WebDAV mode only
    syncUser: "", syncPass: ""  // WebDAV creds — or account email/password in the PWA
}
```

**Important:** `Main.js` reads fresh settings before updating to avoid overwriting changes made by the Settings popup.

### Book Library Storage

Books are stored in `localStorage` under key `ereader_library` as a JSON array of BookData objects. Book content is stored in WebSQL databases (one per book).

### File Import / FileMgr Integration

The built-in webOS FilePicker only shows **indexed** files, which often misses newly-copied ePubs. To solve this:

**Automatic FileMgr Detection:**
1. On "Import ePub", app checks if `ca.canucksoftware.filemgr` is installed
2. If available, uses filemgr's `listFiles` service to scan directories directly (bypasses indexer)
3. If not available, triggers a media rescan (`com.palm.db/find`) and falls back to FilePicker

**FileMgr Integration** (if installed):
- Scans: `/media/internal`, `/media/internal/ebooks`, `/media/internal/books`, `/media/internal/Documents`, `/media/internal/downloads`
- Shows custom picker popup with all found `.epub` files
- Multi-select support with checkboxes
- Displays file sizes

**FilePicker Fallback** (if filemgr not installed):
- Triggers media rescan before showing picker
- FilePicker shows all documents (`fileType: ["document"]`)
- After selection, filters to only `.epub` files
- Non-epub selections show error: "Please select ePub files only"

**Service calls used:**
```javascript
// Check for filemgr
palm://com.palm.applicationManager/listApps

// Scan directories (filemgr)
palm://ca.canucksoftware.filemgr/listFiles {path: "/media/internal/ebooks", sort: "name"}

// Trigger media rescan (fallback)
palm://com.palm.db/find {query: {from: "com.palm.media.types:1"}}
```

Import supports multi-select - users can choose multiple ePubs and import them all at once with progress tracking.

### Share Page

"Share Page" appears in the Book menu (bottom toolbar, book-info popup). It sends the plain text of the current page as an email.

Platform dispatch in `BookReader.handleSharePage()`:
1. **webOS** (`window.PalmSystem`): launches `com.palm.app.email` via `palm://com.palm.applicationManager/launch` with `{summary, text}`
2. **PWA on iOS/Android** (`navigator.share`): invokes the native share sheet
3. **PWA on desktop / older browsers**: falls back to a `mailto:` URL (body truncated to 1800 chars)

Page text is extracted via `EpubRenderer.getPageText()` → `body.getPageText()` → `BookReader.handleSharePage()`.

### Furthest Read Position

`locationsCompleted` (stored in `localStorage` under `ereader_library`) is a **high-water mark** — it only ever advances forward. Jumping to a search result, TOC entry, or any other backward navigation does NOT update it.

**All three write sites are guarded:**
- `BookReader.saveReadingPosition()` — called when leaving the reader
- `Main.handleLocalPositionUpdated()` — fires on every page turn
- `Main.saveReadingPosition()` — called on app backgrounding

Guard pattern in each: `if (position > (current || 0)) { update }`.

The Bookmarks panel shows this value as "Furthest read position". It is also the position the book resumes from when reopened and the value synced to the configured sync backend.

### Cloud Sync Backends (`SyncManager.js`)

`settings.syncMode` selects one of two backends behind the same
`pushPosition`/`pullPosition`/`getSettings` interface — callers never branch:

- **`"webdav"`** (default): the original backend — per-book JSON files at
  `{syncUrl}/.papyrus/{syncKey}.json` with Basic auth. See fix #18 for its
  reliability quirks (423 Locked, status-0 retries, `Origin: null`).
- **`"account"`**: the webOS Archive app-storage service via
  `app/common/webos-app-storage.js` — a **vendored copy of
  `webos-common/AppStorage/webos-app-storage.js`; update it from there, don't
  edit it here.** Same payload, stored at key `book:{syncKey}` under app id
  `com.palm.codepoet.papyrus`. On webOS the device's webOS Account sign-in is
  adopted automatically over the Luna bus (`getAccountToken` — no password in
  the app); in the PWA the user signs in once from Settings (email/password →
  365-day token in localStorage). Values are scrambled client-side by the SDK
  before upload.

Account mode additionally syncs reader prefs (`SYNCED_SETTINGS` subset) at key
`"settings"`: pushed on Settings-popup OK (`pushSettings`), pulled and applied
at app startup (`Main.create` → `pullSettings`). Session state, AI toggles,
and sync credentials are never synced.

Server + protocol docs: `webos-catalog-service` CLAUDE.md (endpoints
`storage.php`, `device.php`); SDK API reference: `webos-common/AppStorage/README.md`.

---

## Architecture: Key Files

| File | Purpose |
|------|---------|
| `app/Main.js` | App controller, library management, settings, About dialog |
| `app/common/EpubRenderer.js` | Core rendering - wraps PageFitter with Enyo events |
| `app/common/FileImporter.js` | ePub import, parsing, library persistence, pre-flight, DB hygiene, IMPORTSTATS |
| `app/common/Dictionary.js` | Define-mode look-up client — calls our proxy, not a third-party API (fix #34) |
| `dictionary.php` | Dictionary proxy (repo root → papyrus.wosa.link). Datamuse → Wiktionary, disk cache, stale-on-error |
| `app/common/ImportSession.js` | Import single-flight lock, cancellation token, step trampoline |
| `src/io/Bytes.js` | Byte primitives. `concatArray` is the engine hot path — append ascending only (fix #33) |
| `tools/run-tests.sh` | Import regression suite — run after any import-path change |
| `app/reading/body.js` | Book view container, coordinates with EpubRenderer |
| `app/reading/BookReader.js` | Touch handling, toolbar, loading spinner |
| `app/reading/BookReader.css` | Reader styling, dogear positioning, z-index layering |
| `app/contentContainer/ContentNavigator.js` | Library grid/list view |
| `app/contentContainer/ItemMenuPopup.js` | Book long-press context menu |
| `app/userPreferences/Settings.js` | Settings popup |
| `app/userPreferences/UserSettings.css` | Settings and About dialog styling |
| `src/display/PageFitter.js` | Binary search pagination algorithm |
| `src/display/HTMLBook.js` | Chunked book storage with WebSQL |
| `src/pdb/EpubReader.js` | ePub parsing and validation |
| `src/MojoCompat.js` | Mojo API shim (Mojo.Controller, Mojo.Event, etc.) |

---

## Key Fixes Applied

### 1. UTF-8 Encoding
PageFitter encoding parameter must be `2` (UTF-8), not `0` (ASCII).

### 2. Location Scale
Uses fixed 0-10000 scale for `locationsTotal` instead of raw byte length.

### 3. Settings Persistence
`Main.js` reads fresh settings from localStorage before updating to avoid overwriting changes from Settings popup.

### 4. Enyo Popup Lazy Loading
Popups that need immediate access must have `lazy: false` to be available before first open.

### 5. FileMgr Integration for File Import
Built-in FilePicker misses non-indexed files. App now auto-detects `ca.canucksoftware.filemgr` and uses it to scan directories directly. Falls back to FilePicker with media rescan trigger if filemgr is not installed.

### 6. Dogear Button Z-Index
Dogear button needs `z-index: 110` to be clickable above the toolbar (`z-index: 105`).

### 7. About Dialog Styling
Remove Enyo's default `border-image` and set explicit `background-color` for proper rounded corners.

### 8. Mojo Compatibility
`src/MojoCompat.js` provides shims for Mojo APIs used by pReader code (Mojo.Controller.errorDialog, etc.).

### 9. SlidingPane Content Panel Width (PWA / Phone Layout)
Never use `width: calc(100% - 320px) !important` or any CSS `!important` override on `.content-panel`. Enyo manages panel widths via inline styles in `applySingleViewLayout` / `applyMultiViewLayout`, and CSS `!important` overrides break single-view (phone) layouts.

**Correct approach** — use `flex: 1` on the content panel definition, with no `width` or `fixedWidth: true`:
```javascript
{name: "contentPanel", peekWidth: 64, flex: 1, dragAnywhere: false, className: "content-panel", kind: "SlidingView", ...}
```
In multi-view mode (desktop), `HFlexLayout` + `flex-grow:1` naturally fills space after the 320px library panel. In single-view mode (phone), `applySingleViewLayout` overrides to `width: 100%`. Enyo also calls `calcFitWidth()` to correctly size the inner content area for both modes. No CSS width override needed.

Do not set a custom `multiViewMinWidth` — the default (500px) correctly puts phones in single-view and desktops in multi-view. Keep `selectContentView` condition as `window.innerWidth < window.innerHeight`.

### 10. SlidingPane Flexbox min-width (PWA / Modern Browser Multi-View)

In modern browsers, Enyo's `validateViewSizes()` sets the inner `$.client` div to `calcFitWidth()` = `paneWidth - offsetLeft - min(slidePos, 0)`. In the peek state this width (e.g. 1610px) exceeds the content panel's flex-allocated size. Modern CSS default `min-width: auto` on flex items then treats 1610px as the content panel's minimum, causing flexbox to shrink the library panel and physically relocate it — AFTER Enyo already computed layout from the correct `offsetLeft`. JavaScript state looks correct; visual layout breaks.

**Fix:**
```css
.library-panel { flex-shrink: 0; }   /* stays 320px; flex won't shrink it */
.content-panel { min-width: 0; }     /* inner div width doesn't set a flex floor */
```

Always apply these two rules whenever Enyo 1 SlidingPane panels live inside a modern flexbox container.

### 11. Phone Layout at ~405px — UNRESOLVED (do not re-attempt without fresh approach)

At browser widths ≤499px (single-view / phone mode), the layout breaks: library panel fills the screen and the content panel only shows a 64px sliver on the right. When the user slides the content panel into view it appears "covered by a copy of the left pane."

**What was tried (all in `ReaderPanel.js`):**
- `create()` calls `showPortraitView(true)` at narrow widths to pre-select content panel — in place.
- `resizeHandler()` override detects multiView flip and calls `showPortraitView`/`showLandscapeView` — in place, with diagnostic `enyo.log`.
- `isWideLayout()` helper for consistent width detection — in place.
- `handleWindowRotated` updated to use `isWideLayout()` (irrelevant in browsers; `sendOrientationChange` never fires because both `orientation` and `lastWindowOrientation` are always `undefined` in the browser, so the event is never dispatched).

**What was traced through Enyo source (enyo-build.js):**
- `SlidingPane.resizeHandler`: `this.getBounds().height && (this.resize(!0), this.inherited(arguments))` — skips everything if pane height is 0.
- `SlidingPane.resize()`: calls `setMultiView(window.innerWidth > 500)` then `validateViews()`. Does NOT re-select panels — only repositions based on the currently selected view.
- `applySingleViewLayout()`: zeroes `peekWidth` on all panels, sets `width:100%`, `fixedWidth:true`.
- `PeekingSlider.calcSlideAfter()`: returns `-contentPeek (-64)` in single-view, which gives 64px peek when library is selected.
- `validateViewPositions()` → cascades `validateSlide()` from first sibling, applying `translateX` based on `offsetLeft`. Library panel (index 0) is NEVER given a JS transform. Content panel gets `translateX(-offsetLeft)` when selected.
- `Pane._selectView()` calls `view.resized()` which triggers `broadcastMessage("resize")` → `resizeHandler()` on the view. This fires our override.

**Root cause not identified.** Static code analysis shows the logic should work, but the user consistently sees the library panel selected at 405px. The `resizeHandler` diagnostic log was added but console output was never obtained. Possible causes not ruled out:
- Service worker cache-first strategy serving stale `ReaderPanel.js` despite cache name bump.
- `SlidingPane.resizeHandler`'s height guard (`getBounds().height`) returning 0 at the time the handler fires, so `resize(!0)` is never called and `this.multiView` never changes.
- Something in the `Pane.transitionView` / `transitionDone` / `setShowing` sequence resetting the selected view after our logic runs.
- The "covered by copy of left pane" visual may simply be both panels having the same `library-background.png` — the content panel IS on top (DOM order) but its ContentNavigator shows an empty state that looks identical to the library background.

**Do NOT retry** by adjusting `showPortraitView` or `resizeHandler` calls — two sessions have been spent here with no result. A fresh approach would require: (a) obtaining the `enyo.log` console output to verify whether `resizeHandler` fires and whether `wasMultiView !== this.multiView`, and (b) using browser DevTools to inspect the actual DOM transforms and `this.view.name` at runtime.

### 12. iOS Safari File Import (`viewport-fit=cover` breaks the file picker)

**Problem:** Adding `viewport-fit=cover` to the viewport meta tag (done for safe-area insets on notched devices) caused iOS Safari to stop routing the native file picker result back to off-screen `<input type="file">` elements. The `change` event never fired, so imports silently failed.

**Root fix** (`index.html`): Removed `viewport-fit=cover`. The viewport meta reverts to `width=device-width, initial-scale=1.0`.

**Why the toolbar still clears the gesture area:** `BookReader.css` already uses `max(env(safe-area-inset-bottom), 20px)` for the toolbar bottom offset. Without `viewport-fit=cover`, `env()` returns 0 and the `20px` floor keeps the toolbar above the system gesture zone. No visual regression.

**Supporting changes (`webos-compat.js`):**
- Hidden file `<input>` uses `opacity:0` (not `display:none` or `visibility:hidden`) — iOS suppresses `change` on invisible inputs, but opacity:0 is safe.
- Simple `change` + `input` event listeners (no focus-poll fallback needed once `viewport-fit=cover` is removed).
- iOS overlay gets a stable DOM id (`papyrus-ios-picker-overlay`) and a global close handle (`window.__papyrusCloseIOSPickerOverlay`) so `Main.js` can dismiss it reliably.

**Supporting changes (`Main.js`):**
- `dismissIOSPickerOverlay()` helper: closes via the global handle AND via DOM id lookup as a belt-and-suspenders fallback.
- Called at the top of `handleFilePicked()` and `importMultipleEpubs()` so the overlay is always dismissed whether or not files were selected.
- Duck-typed File object check (`.name` is a string) instead of `instanceof Blob` — some iOS versions fail the realm check even for valid File objects.

### 13. ePub Metadata Parsing — Namespace and Multi-Title (`EpubReader.js`)

**Problem:** `getElementsByTagName("title")` is namespace-fragile. In OPF XML, the element is `<dc:title>` (qualified name `dc:title`, local name `title`). Strict XML parsers (some older Android WebViews) return nothing for a plain-name lookup. Additionally, ePubs for series books often have multiple `<dc:title>` elements — e.g. `<dc:title>Star Trek</dc:title>` (series) followed by `<dc:title>Star Trek Picard: 01 The Last Best Hope</dc:title>` (main). `[0]` always picked the series title.

**Fix:** Use `getElementsByTagNameNS(DC_NS, "title")` with fallbacks; prefer the element tagged `title-type="main"` via ePub3 `<meta refines>`, skip `"collection"` and `"subtitle"` types, fall back to longest remaining title. Same namespace-aware treatment applied to `dc:creator`, `dc:language`, and the new `dc:identifier` extraction.

**Scope:** Affects all platforms (confirmed broken on webOS, old Android, new Android — not iOS-specific).

### 14. ePub `dc:identifier` as Sync Key (`SyncManager.js`, `BookData.js`, `EpubReader.js`)

**Problem:** Sync keys derived from title+author slug were inconsistent across platforms because metadata quality varies: webOS OPF parser, old Android WebView, and new Chrome all produced different titles for the same book, giving different filenames on the WebDAV server.

**Fix:** Extract the ePub's `dc:identifier` (referenced by `<package unique-identifier="...">`) at import time and store it in `BookData.epubIdentifier`. `SyncManager.makeSyncKey(title, author, identifier)` uses the identifier as the primary key (e.g. `urn:isbn:9780062892058` → `isbn_9780062892058`); falls back to the old title+author slug when identifier is null. `pullPosition` retries with the legacy key on 404 for backward compatibility with existing sync files.

**Note:** Books imported before v1.3.0 have `epubIdentifier = null` and continue to use the title+author key. Re-importing a book on any device will populate the identifier going forward.

### 15. Service Worker Update Cycle — Self-Caching and HTTP Cache

Two failure modes that permanently lock clients to old code:

**SW self-caching (iOS Safari bug):** iOS routes the SW update check through the active SW's fetch handler. If `serviceworker.js` is in the SW cache, the old SW serves itself to the browser's update check and no update is ever detected.

**Fix in `serviceworker.js` fetch handler:**
```javascript
if (url.pathname.endsWith('/serviceworker.js')) return; // never cache self
```

**HTTP cache (all browsers):** Chrome/Firefox bypass the SW handler for update checks but still respect HTTP `Cache-Control`. If nginx serves `serviceworker.js` with any `max-age`, browsers cache it at the HTTP layer and the update check never reaches the server — even in incognito.

**Fix in nginx** (Papyrus server block):
```nginx
location = /serviceworker.js {
    add_header Cache-Control "no-store, no-cache, must-revalidate";
    add_header Pragma "no-cache";
    try_files $uri =404;
}
```

**Fix in `index.html`:**
```javascript
navigator.serviceWorker.register('serviceworker.js', { updateViaCache: 'none' })
```

**Stale code without a `CACHE_NAME` bump:** the fetch handler was cache-first for everything, so a deploy that skipped `build.sh` never reached installed clients. Navigations and `.html/.js/.json/.css` are now network-first (cache only as the offline fallback); books, images and fonts stay cache-first. Both halves matter: a fresh page booting against cached `src/*.js` is a mixed build.

**Deploy checklist:** Bump `CACHE_NAME` in `serviceworker.js` AND the build string in `Main.js` together on every deploy. The build string is the only visible proof of which version clients are actually running.

### 16. Reader Toolbar — Layout Shrink When Controls Appear (`BookReader.css`)

**Problem:** On Android Chrome (confirmed) and Safari (observed, fix pending), when the reader toolbar is shown the entire page content shrinks ~5%. Hiding the controls restores full size. The effect is a jarring reflow every time the user taps to show/hide the toolbar.

**Root cause:** `.bottom-row-controls` was missing `box-sizing: border-box`. Its 15px horizontal padding created overflow beyond the declared width, triggering the browser's "layout is wider than viewport" detection. The browser responded by shrinking the layout viewport to fit — the same mechanism that makes pages zoom out when content overflows on mobile.

**Fix already applied (`BookReader.css` line ~91, commit `60adc2c`):**
```css
.bottom-row-controls {
    box-sizing: border-box;   /* padding stays inside declared width; no overflow */
    ...
}
```

**Resize handler (`BookReader.js`):** The resize handler was also updated to ignore height-only changes (URL bar appearing/disappearing on mobile scroll) by comparing `window.innerWidth` on successive resize events — prevents spurious page reflows when the browser chrome toggles.

**Status:** Fix is in place for Android Chrome. Safari shows the same ~5% shrink — investigation deferred. Check whether any other element in the toolbar stack lacks `box-sizing: border-box` before looking elsewhere.

### 17. Popup Menus Disappearing Immediately on Chrome / iOS Safari (`enyo-build.js`, `BookReader.js`)

> **Superseded (2026-12):** the duplicate-tap filter is now the SDK's Enyo patch 0019, a dispatcher feature that drops the browser's duplicate before any control sees it. The per-widget checks below (BasicPopup, Button, BookReader) and the `webos-compat.js` hook from fix #37 were removed when Enyo started coming from the SDK. Note the SDK stamps `_lastSyntheticTime` with `performance.now()`, not `Date.now()`, so don't compare it against `Date.now()`. The history below is kept for context.

**Problem:** Reader toolbar overlays and FontBox popups appeared for a split second and then immediately dismissed on Chrome 56+ and iOS Safari 15.4+. The app menu was also broken (tapping it did nothing) when an earlier fix using `{passive: false}` was attempted.

**Root cause:** Two things interact:
1. Chrome 56+ and iOS Safari 15.4+ treat `document.ontouchstart = fn` as a passive listener, so `preventDefault()` inside `iphoneGesture.touchend` is silently ignored. The browser fires its own native (`isTrusted = true`) `mousedown` + `click` events *in addition to* Enyo's synthetic ones from the same touch.
2. `BasicPopup.mousedownHandler` sets `_didOpenMousedown = true` on every mousedown — including the duplicate native one. When the native `click` then fires, `processClick` closes the popup immediately.

**What was tried and reverted:** Setting `{passive: false}` on the `ontouchstart` listener in `iphoneGesture.connect()` suppressed all native click events, breaking the app menu's `addEventListener('click', ...)` handler entirely.

**Fix applied (`enyo-build.js`):**

*1. Stamp a timestamp on each synthetic event in `iphoneGesture.touchend`:*
```javascript
touchend: function(a) {
    this._lastSyntheticTime = Date.now();
    this._send("mouseup", a.changedTouches[0]);
    this._send("click", a.changedTouches[0]);
},
```

*2. In `BasicPopup.mousedownHandler`, skip `_didOpenMousedown` when the event is a native duplicate of a recent synthetic:*
```javascript
mousedownHandler: function(a, b) {
    var isDuplicate = b.isTrusted && enyo.iphoneGesture &&
        enyo.iphoneGesture._lastSyntheticTime &&
        (Date.now() - enyo.iphoneGesture._lastSyntheticTime < 500);
    if (!isDuplicate) this._didOpenMousedown = true;
    return this.modal && !b.dispatchTarget.isDescendantOf(this) && b.preventDefault(),
           this.fire("onmousedown", b);
},
```

*3. In `BookReader.handleMouseDown`, same isTrusted + timestamp guard prevents the toolbar overlay from toggling twice per tap:*
```javascript
handleMouseDown: function(inSender, inEvent) {
    if (inEvent && inEvent.isTrusted && typeof enyo !== 'undefined' &&
        enyo.iphoneGesture && enyo.iphoneGesture._lastSyntheticTime &&
        (Date.now() - enyo.iphoneGesture._lastSyntheticTime < 500)) {
        return;
    }
    // ... rest of handler ...
},
```

**Key insight:** `isTrusted === true` identifies native browser events; Enyo synthetic events are plain objects with `isTrusted === undefined`. The 500ms window handles any realistic tap duration.

### 18. WebDAV Sync Reliability — 423 Locked and Status-0 Retries (`SyncManager.js`, `Main.js`)

**Problem 1 — HTTP 423 Locked:** WebDAV PUT returned 423 when the ownCloud desktop client held a lock on the sync file or directory. The error surfaced as a generic "Sync error (HTTP 423)" with no guidance. Worse, the lock persists even after deleting the sync file because ownCloud stores locks in its database, not in the file.

**Fix:** `pushPosition` now uses an inner `handlePutStatus(status, isRetry)` handler. On 423 (and not already a retry), it waits 3 seconds and retries once — enough time for a transient desktop-client lock to clear. If the retry also fails it reports the error. `Main.js` shows a specific message: *"Sync file is locked by another app. Wait a moment and try again."*

**Problem 2 — Status 0 on first Sync Now for a never-synced book:** The first manual sync on a brand-new book failed with "Cannot reach sync server" but succeeded on the second tap. `pullPosition` already had a 2-second status-0 retry (for cold TLS handshakes on webOS), but `pushPosition` gave up immediately on status 0. The CORS OPTIONS preflight for the PUT can fail on first connection, returning status 0 to JS.

**Fix:** `pushPosition` now also retries on status 0 (same 2-second delay, same once-only guard via `isRetry`). Both 423 and status-0 retries share the `isRetry` flag so at most one retry ever fires regardless of which condition triggers first.

**Error messages added to `Main.js` `syncNow`:**
```javascript
var errMsg = pushStatus === 0   ? "Could not reach sync server." :
             pushStatus === 423 ? "Sync file is locked by another app.\nWait a moment and try again." :
                                  "Sync error (HTTP " + pushStatus + ").";
```

### 19. Import Pipeline — Performance Sensitivity and Protected Invariants

**Do not change `EpubReader.js` or `HTMLBook.js` without a before/after import timing test on a real webOS TouchPad.**

> **Update (fix #33):** the headline slowdown this section was written around turned out to be a quadratic `concatArray`, now fixed, and there is an automated suite (`./tools/run-tests.sh`) that catches correctness and work-volume regressions in seconds. The device-timing rule below still stands — the suite runs under Node and cannot measure webOS wall-clock.

The import pipeline is fragile in ways that are not obvious from static code analysis:

**EpubReader.js affects both display AND import.** Any change to how EpubReader loads or processes images will affect the import path, not just the book-open path. A change made to improve cover image display silently made Cognition in the Wild (40+ images, 83 text chunks) balloon from 3 minutes to 10+ minutes on device. The root cause was never fully isolated before the change was reverted.

**HTMLBook.js `tagWorker` defer() calls are expensive on old WebKit.** Each `Function.prototype.defer()` call on webOS TouchPad JavaScriptCore (~1GHz ARM) costs ~35ms of real time. The tagWorker already yields once per img tag — that is intentional and sufficient. Do NOT add additional defer() calls inside the img processing path for normal-sized images.

**Synchronous `btoa()` is fast for small images.** On old WebKit, `btoa()` is O(n²) on very large strings (hundreds of KB to MB), but for images under ~100KB it completes in milliseconds. Replacing synchronous btoa with async chunked encoding (one defer per 3KB chunk) makes small image encoding 5–10× slower because the per-defer overhead exceeds the btoa time. Only use async chunked encoding for images above a size threshold (e.g. 200KB+).

**Canary test for import performance:** Import "Cognition in the Wild" (a heavily illustrated cognitive science textbook, ~83 text chunks, 40+ GIF images). On a webOS TouchPad at commit `656db0e`, this completes in approximately 3 minutes. Any regression beyond 5 minutes indicates a problem in the import pipeline.

**The `asyncHandled` pattern was tried and reverted.** A session attempted to fix a btoa hang on a large cover image (Star Trek Picard, 1.44MB decompressed) by making all image encoding async-chunked. This was reverted because it made typical imports 3× slower. If the large-image btoa hang is revisited, the fix must be gated by image size — not applied universally.

**The correct fix for oversized images is a skip guard — see fix #26.**

### 20. `<font>` Tag Override — Font Controls Ignored by Old ePubs (`common.css`)

**Problem:** ePubs produced by early Sigil, calibre, and PDF-to-ePub converters use deprecated HTML `<font face="..." size="...">` tags for all text. The `face` and `size` attributes act as element-level style declarations and override CSS inheritance from the container. `EpubRenderer.applyFont()` sets `font-family` and `font-size` as inline styles on `.epub-page-container`, but `<font>` elements inside the container ignore those inherited values entirely. Result: the user's font face and font size controls have no visible effect on the text. As a secondary symptom, `<br/>` tags (which use the *container's* line-height) did respond to font size changes, so increasing size only made paragraph spacing larger without making text bigger.

**Fix (`common.css`):** CSS rules scoped to `.epub-page-container` and `.epub-offscreen` force `<font>` elements to inherit font-family with `!important`. The seven HTML `size` attribute values (1–7) are mapped to proportional `em` units so the book's relative size hierarchy (headings vs. body vs. captions) is preserved while everything scales with the user's chosen base size:

```css
.epub-page-container font,
.epub-offscreen font { font-family: inherit !important; }

.epub-page-container font[size="1"], .epub-offscreen font[size="1"] { font-size: 0.67em !important; }
.epub-page-container font[size="2"], .epub-offscreen font[size="2"] { font-size: 0.83em !important; }
.epub-page-container font[size="3"], .epub-offscreen font[size="3"] { font-size: 1em   !important; }
.epub-page-container font[size="4"], .epub-offscreen font[size="4"] { font-size: 1.17em !important; }
/* ... 5/6/7 similarly ... */
```

Rules are applied to **both** `.epub-page-container` and `.epub-offscreen` so the PageFitter binary search measures content at the same size that is displayed — keeping pagination consistent. No re-import required; this is a render-time CSS change. Modern ePubs that use proper CSS (not `<font>` tags) are completely unaffected.

### 21. Excessive `<br/>` Spacing from Table-Based Old ePub Layout (`common.css`, `EpubReader.js`)

**Problem:** ePubs converted from PDFs or HTML using table-based layout (common 2007–2012 era, e.g. "Cognition in the Wild") wrap each paragraph in a 5-row `<table>`. `EpubReader` converts `<table>` and each `<tr>` opening to `<br/>`, so a single paragraph structure produces 6 consecutive `<br/>` tags, and the gap between two adjacent paragraphs becomes 12. At 18px text with 1.6 line-height (~29px/break), 12 breaks consume ~350px — easily a third of a page — purely as whitespace.

**Fix (`common.css`):** CSS adjacent-sibling selector hides the 3rd `<br/>` onward in any consecutive run:

```css
.epub-page-container br + br + br,
.epub-offscreen br + br + br { display: none; }
```

**Critical constraint — why `</p>` must emit a chain-breaker span (`EpubReader.js`):**

CSS `br + br + br` counts adjacent sibling **elements**, ignoring text nodes. Without a chain-breaker, every `<br/>` in a chapter (across all paragraphs) forms one continuous sibling chain. For a modern ePub that uses only `<p>` tags (each converted to `<br/>\t` open + `<br/>` close), a chapter of n paragraphs produces 2n consecutive `<br/>` siblings. The 3rd `<br/>` (the opening of the 2nd paragraph) gets hidden — collapsing all paragraphs past the first onto one line.

**Fix:** `EpubReader.js` emits `<span class="pb"></span><br/>` for `</p>` instead of just `<br/>`. The empty span is an element sibling that resets the CSS chain at every paragraph boundary. For normal books, runs never reach 3 consecutive `<br/>`; for old table-layout books, the table/tr-generated `<br/>` still form 3+ runs between paragraphs and get correctly suppressed.

**Re-import required:** Books already imported before this fix have the old HTML structure (no span chain-breakers). For already-imported modern ePubs where bold/italic/line-breaks appear broken, delete and re-import the book. Old table-layout books already in the library continue to work with the CSS rule alone.

### 22. Pop-Balloon Popup White Rectangle on webOS (`BookReader.css`, `BookReader.js`)

**Problem:** On webOS, all popup menus (Book menu, Font, Brightness) showed a white rectangle behind their rounded balloon borders when the reader was in sepia or black theme.

**Two root causes:**

1. `.pop-balloon.enyo-popup` had `border-image: none` to suppress the Enyo Onyx popup background, but webOS old WebKit only understands `-webkit-border-image`. The Onyx `popup.png` (white/grey rounded rectangle) was still rendering behind the balloon image. **Fix:** added `-webkit-border-image: none` to `.pop-balloon.enyo-popup`.

2. `BookReader.updateThemeClass()` called `this.$.body.changeCSSClassesTo()` but never `this.$.bottom_row.changeCSSClassesTo()` or `this.$.top_row.changeCSSClassesTo()`. The Book menu, font, and brightness popups kept their initial `white` class permanently regardless of theme. **Fix:** both calls added to `updateThemeClass`.

### 23. Search Feature — Event Re-entrancy (`Main.js`)

**Problem:** Tapping the magnifying glass, typing, and pressing Enter did nothing. The search query event from the toolbar reached `top_row` (logged) but produced no visible result.

**Root cause:** `Main.handleSearchQueried` called `sv.doSearch()`, which internally fires `onSearchQueried` back up through `SlideoutPanel` → `Main.handleSearchQueried` → `sv.doSearch()` → infinite synchronous recursion. webOS JavaScriptCore stack-overflowed before any DOM update was flushed, so the panel never opened.

**Fix:** `_searchInProgress` flag (wrapped in try/finally) in `Main.handleSearchQueried` detects the re-entrant call from `SearchView.doSearch()` and returns immediately, breaking the cycle. The underlying `SearchView.doSearch()` then completes normally and calls `EpubRenderer.searchBook()`.

### 24. Furthest Read Position — High-Water Mark (`BookReader.js`, `Main.js`)

**Problem:** Jumping to a search result (or any backward navigation) updated `locationsCompleted` to the earlier position, overwriting the user's actual reading progress. The Bookmarks panel showed the search result location as "Last read position".

**Fix:** All three write sites for `locationsCompleted` now guard with `if (newPos > prev) { update }`:
- `BookReader.saveReadingPosition()`
- `Main.handleLocalPositionUpdated()` — fires on every page turn (in-memory only at the time; see #25, which made it also write `localStorage`)
- `Main.saveReadingPosition()` — called on app backgrounding

Label in the Bookmarks panel updated from "Last read position" to "Furthest read position".

### 25. Reading Position Lost on Swipe-Away — Save Guard Defeated by In-Memory High-Water (`Main.js`, `BookReader.js`)

**Problem:** Read a book from 75% to 85%, swipe the app card away (so sync does not fire or fails for lack of connectivity), reopen — the book shows 85% for a moment and then snaps back to 75%. Felt like sync was overwriting the position, but the sync-pull guard (`remote.position > localPos`) was actually correct. The position was never durably saved in the first place.

**Root cause:** The furthest-read position was only ever written to `localStorage` by `saveReadingPosition()`, which runs on clean exit / window deactivate. But:
1. `Main.handleLocalPositionUpdated()` advances `this.currentBook.locationsCompleted` **in memory on every page turn** — no `localStorage` write.
2. `saveReadingPosition()` then guards with `if (position > this.currentBook.locationsCompleted)`. Because step 1 already set `locationsCompleted` equal to the current page, the guard is **always false**, so it never wrote to `localStorage` and never pushed to the server.

So the new position lived only in the killed process's memory. `localStorage` and the server both kept the old value. Network sync was the *only* path that ever persisted progress; when it failed, the read position was lost. (This also reveals fix #24's description was wrong: `handleLocalPositionUpdated` was an in-memory-only path, not a `localStorage` write path.)

**Fix:**
- `Main.handleLocalPositionUpdated()` now calls `updateBookInLibrary()` on every forward advance, persisting the high-water mark to `localStorage` per page turn — durable regardless of connectivity or whether an exit handler ever fires. Still guarded by `>` so backward navigation never lowers it.
- `Main.saveReadingPosition()` decoupled the server push from the local-write guard: it now always pushes the current high-water mark on exit/deactivate, even when `locationsCompleted` was already advanced in memory.
- `BookReader.syncPullPosition()` (auto-pull on open) now pushes the local position **up** to the server when local is ahead of remote (the stale-server case), instead of doing nothing.
- `Main.maybeBackgroundSync()` adds a throttled in-session server push so a mid-reading kill does not strand the server at a stale position. Fires at most once per `SYNC_PUSH_EVERY_N_TURNS` (5) forward page turns AND no more often than `SYNC_PUSH_MIN_INTERVAL_MS` (30s) apart — the time floor keeps rapid page-flipping (searching for something) from hammering the WebDAV server or tripping ownCloud 423 locks (fix #18). Local persistence is still every page turn; only the network push is throttled.

**Push triggers (server), full set:** book open (push-up if local ahead), every 5 page turns / 30s while reading (`maybeBackgroundSync`), leaving reader, window deactivate/blur, manual Sync Now. **Pull:** book open only.

**Deploy note:** This is JS-only. Bump `CACHE_NAME`/build string and redeploy; verify clients aren't served a stale `serviceworker.js` (see fix #15).

**Tunables:** `SYNC_PUSH_EVERY_N_TURNS` (5) and `SYNC_PUSH_MIN_INTERVAL_MS` (30000) are class fields on `ereader.Main` in `Main.js`, right above `maybeBackgroundSync()`.

**Status / resume here (as of build v92, ipk `com.palm.codepoet.papyrus_1.3.4_all.ipk`):**
- Code complete and packaged. Build bumped v91 → v92. **NOT yet verified on a real device** — this was the stopping point.
- **Verify the original repro:** open a book ~75%, read to ~85%, swipe the app card away (no clean exit, or with no connectivity), reopen. Expected: stays at 85% (was snapping back to 75%). The local `localStorage` write per page turn is what makes this hold even when sync fails.
- **Verify background push throttle:** with sync enabled and reachable, watch `palm-log -f com.palm.codepoet.papyrus` for `Sync: background push at position=` lines — should appear ~every 5 pages while reading and be suppressed during rapid page-flipping (the 30s floor).
- **Watch for stale SW:** confirm About dialog shows `(build v92)` on the test device; if it shows v91 the device is running cached code, not this fix (see #15).
- **Open follow-up (not done, optional):** background push and the exit/deactivate push can both fire within ~30s of each other (harmless idempotent PUTs; SyncManager has 423 retry). If desired, have `Main.saveReadingPosition()` stamp `this._lastBgPushTime = Date.now()` after it pushes so the throttle counts pushes of any kind. Skipped to avoid cross-method coupling.

---

### 26. Oversized Image Skip — Hour-Long Import on ePubs with Large Covers (`HTMLBook.js`, `EpubReader.js`)

**Problem:** `HTMLBook.tagWorker` called `bytesToBase64(bytes)` synchronously when it encountered any `<img label>` tag, with no size guard. For ePubs with a cover image over ~1MB (e.g. Star Trek Available Light, 2.4MB JPEG), this triggered the O(n²) `btoa()` path on webOS old WebKit and caused the import to hang for over an hour. `EpubReader.getCoverImage()` already had a 1.5MB guard for the library thumbnail, but the rendering/storage path in `tagWorker` had none.

**Two-part fix:**

*1. `HTMLBook.tagWorker` (`src/display/HTMLBook.js`)* — after the `bytes == null` check, skip images above 1MB on webOS: push the label into `imgNameBuffer` (so it is never retried), set `breakForWebOS = false`, and `break`. The image is not stored in WebSQL; it will appear blank when reading on webOS, which is acceptable.

*2. `EpubReader.getDataContent` (`src/pdb/EpubReader.js`)* — before calling `uncompressAsync`, check `zipped.file.uSize > 1048576` and skip decompression on webOS (calls `loadWorker` with `null` data immediately). Saves ~1–2 seconds of DEFLATE work on top of the btoa fix. Both guards use `typeof window !== 'undefined' && window.PalmSystem` for webOS detection.

**Threshold:** 1MB (1,048,576 bytes) on webOS; no limit on other platforms. Matches the spirit of `getCoverImage()`'s 1.5MB guard. Images under 1MB (the vast majority of in-chapter images) are unaffected.

**Effect on cover thumbnail:** Covers above 1.5MB are already skipped by `getCoverImage()` (existing guard) and will show no thumbnail in the library on webOS. The cover page in the book also shows blank on webOS when the cover image exceeds 1MB. Both show normally on PWA/desktop (fast btoa, no limit).

**Font files:** Font TTFs in the manifest are already excluded from import — they don't pass the `entry.type.startsWith("image/")` check in `getDataContent` and are never loaded or btoa-encoded. No action needed for fonts.

### 27. Enyo Package Size — Unused Locale Data Removed

The `.ipk` grew to ~7MB partly because `enyo/build/g11n/` contained 2.7MB of locale data files, most for features the app never uses.

**What was deleted (safe to remove — zero references in app code):**
- `enyo/build/g11n/phone/` — 1.9MB, country phone-number format data
- `enyo/build/g11n/address/` — 116K, address format data
- `enyo/build/g11n/name/` — 92K, name format data
- `enyo/build/g11n/css/` — 8K, unreferenced
- `images/test-pages.png` and `images/test-pages-2.png` — 528K combined, Kindle test assets

**What was kept:** `enyo/build/g11n/base/` (600K) — all four subdirs (`formats/`, `datetime_data/`, `character_data/`, `number_data/`) are loaded at runtime via synchronous XHR by `enyo.g11n.DateFmt` (list-view "Opened" dates) and `enyo.g11n.NumberFmt` (location percentage). Removing `base/` would cause those formatters to silently return `undefined`.

**`enyo/lib/`** (2.4MB: telephony, authlib, contacts, print, wifi) was also unused. Since Enyo comes from the SDK, `build.sh` leaves out `lib/` and `source/` along with the g11n folders above, so the `.ipk` went from 6.2MB to 4.6MB.

### 28. Dictionary Look-up (Define mode) — Word Hit-Testing and webOS Font Caveats

Tap a word in the reader to look up its definition. Entered from a **"Define..."** item in the book menu (`BookInfoPopup.js`); the next page tap resolves to a word, is looked up through our own dictionary proxy (see fix #34 — the original dictionaryapi.dev backend died), and is shown in a themed centered card. Mode auto-exits after one lookup (even on failure) or can be toggled off from the menu.

**Files:** `app/common/Dictionary.js` (new — `PapyrusDictionary.lookup`; see fix #34 for the current backend), `app/reading/DefinitionPopup.js`/`.css` (new — the card), plus `EpubRenderer.js` (word hit-test), `body.js` (pass-throughs), `BookInfoPopup.js` + `bottom_row.js` (menu item + checkmark), `BookReader.js` (Define-mode state + tap intercept), `common.css` (highlight), `depends.js`.

**Word hit-testing is geometric, NOT `caretRangeFromPoint` (`EpubRenderer.getWordAt`).** The caret API was tried first (both `caretRangeFromPoint` and a `Selection.modify` word-snap) and returned nothing usable on the target platform — every tap resolved outside the page container, almost certainly because an overlay intercepts the caret hit-test. The working implementation (`_charAt`) walks the page container's own text nodes via a `TreeWalker` and uses per-character `Range.getBoundingClientRect()` to find the glyph under the tap (nearest glyph on the line if the tap lands in a gap), then `_expandWord` grows to word boundaries. Because it only ever inspects text INSIDE `.epub-page-container`, no overlay can throw it off, and it behaves identically on webOS old WebKit and modern browsers. **Do not "simplify" this back to `caretRangeFromPoint`.** `getLastWordFailReason()` surfaces a short reason (shown in the banner) for diagnosing misses without device logs.

**Tapped-word highlight:** the word's range is wrapped in a `.define-highlight` span (translucent yellow, `common.css`) while the definition shows; cleared on popup close (`onClosed` → `body.clearWordHighlight`) and dropped automatically when a page turn re-renders `innerHTML`.

**webOS font caveats (all confirmed as tofu / placeholder boxes on the TouchPad):**
- **IPA phonetic is suppressed on webOS** (`DefinitionPopup._pickPhonetic` returns `""` when `window.PalmSystem`). The old font set has no IPA coverage. Still shown on PWA/desktop.
- **Menu checkmark uses webOS's own asset**, not a glyph. `U+2713` renders as a box, so `BookInfoItem.setChecked` toggles a `.bookinfo-checked` class whose background is `enyo/build/palm/themes/Onyx/images/checkmark.png` (the blue system-menu check, visible on all three menu themes; relative path from `BookReader.css` is `../../enyo/build/...`). An earlier "(on)" text suffix was rejected as ugly.
- **Example quotes use straight `"`**, not curly, for the same reason.

**Network:** `Dictionary.js` reuses the `SyncManager` XHR idiom — `Origin: null` header (webOS `file://`) and a one-time status-0 retry — for old-WebKit compatibility. No `fetch`/Promises. Fails gracefully to "No definition found" (404) / "Couldn't reach the dictionary" (status 0).

**Chrome stays visible in Define mode** (`BookReader.handleDefineModeToggle`). In Define mode every page tap is a word look-up, so hiding the toolbars would make the book menu — the only manual way to toggle the mode off — unreachable. Do not hide overlays on entering Define mode.

### 29. Discuss in Claude — Optional Hand-off to the Claude Chat App

Hands the current reading passage to the separate **Claude Chat** webOS app (`org.webosarchive.claudechat`, at `~/Projects/enyo2-claudechat`) so the user can discuss the book with Claude. Opt-in and gated, because some users don't want AI.

**Gating (per platform, in `BookReader.updateClaudeMenuAvailability()`):**
1. **Setting on** — `enableAIFeatures` in `ereader_settings`, **default OFF**, toggled in Preferences (`Settings.js`, "Enable AI Features" — a shared gate for any future AI features, not Claude-specific). Required on all platforms.
2. **webOS** (`window.PalmSystem`): additionally requires **Claude Chat installed** — `detectClaudeApp()` calls `palm://com.palm.applicationManager/listApps` and sets `this.claudeInstalled` when it finds `org.webosarchive.claudechat` (`handleClaudeListApps`). Hand-off is app-to-app (see launch contract below).
3. **PWA / browser** (no `PalmSystem`): setting-on is enough — there is no local app, so it opens the public **claude.ai** site instead (see web path below). No install check.

`updateClaudeMenuAvailability()` calls `bottom_row.setClaudeAvailability()` → `BookInfoPopup.setClaudeAvailability()` → `this.$.claude.setShowing()`. Called on every `showOverlays()` so toggling the setting mid-session takes effect without reopening the book, and again when `listApps` resolves. The `claude` `BookInfoItem` ships `showing: false`.

**Platform dispatch (`BookReader.launchClaudeChat`):** `window.PalmSystem` → `launchClaudeApp` (app hand-off); else → `openClaudeWeb`.

**Menu wiring** mirrors "Share Page": `BookInfoPopup` item `claude` → `bottom_row` `onDiscussInClaude` → `BookReader.handleDiscussInClaude`.

**Passage extraction — previous + current + next page (`EpubRenderer.getAdjacentPagesText`).** Current page is the live `getPageText()`. Adjacent pages are computed on **`preloaderFitter`** (the existing background PageFitter — never the user's `pageFitter`, so no visible page turn) synced to the current position, rendered into the hidden `preloadOffscreen` node purely to read `innerText`. Async (fitter binary search is callback-based). Cancels any in-flight preload first (`preloadToken++`); a later page turn reschedules preloading normally. Returns `""` for prev/next at book boundaries.

**Launch contract.** `BookReader.launchClaudeChat()` calls `palm://com.palm.applicationManager/launch` with:
```javascript
{ id: "org.webosarchive.claudechat",
  params: { mode: "bookchat", query: "",
            title: encodeURIComponent(title), author: encodeURIComponent(author),
            context: encodeURIComponent(prevCurNextText) } }
```
Values are URI-encoded so the receiver's `decodeURIComponent` round-trips them (matches Claude Chat's JustType `query` convention). `context` is capped at `CLAUDE_CONTEXT_MAX` (7000 chars) to stay under webOS launch-param size limits.

**Web path (`BookReader.openClaudeWeb`, PWA / browser only).** No local app and no hidden-context channel, so the framing + passage are folded into one prompt and opened at `https://claude.ai/new?q=<encoded prompt>` via `window.open(url, "_blank")` (falls back to `location.href`). The passage is trimmed in a loop (~12%/pass) until the **fully-encoded URL** is under `CLAUDE_WEB_URL_MAX` (2000 chars) — NOT a raw-character cap: `encodeURIComponent` inflates text unpredictably (spaces/newlines → `%XX`), so only the encoded URL length actually bounds what the server sees, and an over-long URL risks a 414. The loop converges in a handful of passes (input is already ≤`CLAUDE_CONTEXT_MAX`). **Priority:** only the passage (`ctx`) is trimmed — the fixed `prefix` (title, author, framing) and `suffix` are never cut, so the model always gets book identity + intent and fits in as much passage as the URL budget allows. This assumes the modern web is reachable (true in PWA/desktop, never on webOS).

**Receiver side (Claude Chat repo, separate app):**
- `source/app.js` `_jtOnLaunchParams` branches on `lp.mode === "bookchat"` (distinct from a JustType search) and routes `{context, title, author}` to `App._appView.handleBookChat` (with a `_pendingBookChat` stash drained in `RootView.rendered`, same pattern as `_pendingQuery`).
- `source/views/views.js` `ChatView.handleBookChat` starts a fresh conversation, stores the passage in-memory as `_bookContext` (NOT persisted; cleared by `newChat()` and `handleJustTypeQuery()`), adds a **persisted** "Let's talk about …" intro as a real assistant message (so it survives refreshes — e.g. after visiting History — and becomes the conversation's history preview), and — unlike JustType — does **not** auto-send; the user types their own question. `Conversation.getApiMessages()` strips leading non-user messages, so that intro (a leading assistant turn) is never sent to the API. No emoji/curly quotes in visible webOS text (tofu on the old font — see #28).
- `_dispatch` layers the passage onto the system prompt via `_composeBookSystemPrompt(base, bc)` for that conversation only (the user's saved system prompt is untouched). The context rides in the **system prompt**, not as a visible transcript message, so it stays hidden but in scope for the whole discussion.
- No `appinfo.json` change: a direct `applicationManager/launch` delivers `params` to `PalmSystem.launchParams` regardless of the `universalSearch` registration.
- Caveat: Claude Chat silently routes to Settings if no API key is configured; the book context stays in memory so it still applies once a key is set.

**Deploy:** JS-only on both apps. Bump each app's build/cache string and redeploy (Papyrus: `build.sh`; watch for stale service-worker cache per fix #15).

**Status / resume here (end of 2026-07-24):**
- Code complete on **both** apps; all files pass `node --check`. Changes are **uncommitted** in both working trees (Papyrus `webos-papyrus-ereader` and Claude Chat `~/Projects/enyo2-claudechat`) — nothing committed yet.
- PWA was redeployed and confirmed loading (an "App init failed: … DefinitionPopup" error during testing was just a stale service-worker cache — resolved by a hard refresh, not a code bug; see fix #15).
- App icons were replaced from `app/icon-256.png` (all `app/icons/*` + `app/icon.png`); `icons/512.png` is a 2× upscale (soft) and `meta/1005822/icon-256.png` (store copy) was intentionally left on the OLD design.
- **Not yet verified — the point of the pending real-world tests:**
  1. **webOS app-to-app hand-off** — book menu → "Discuss in Claude…" launches `org.webosarchive.claudechat` with the `mode:"bookchat"` params and Claude answers with passage context. (`.ipk` builds via `build.sh` but device install/verify pending.)
  2. **PWA/desktop web path** — opens `claude.ai/new?q=…`. **Biggest unknown:** whether the `q=` prefill survives claude.ai's login redirect for a logged-out user. If it doesn't, revisit `openClaudeWeb`.
  3. **Adjacent-page extraction** (`getAdjacentPagesText`) returns sensible prev/next text on real books (esp. at chapter/file boundaries and book start/end).
  4. **Gating** — item hidden when "Enable AI Features" is off; on webOS also hidden when Claude Chat not installed; visible on PWA with the setting on.
  5. **History preview** shows the intro/cue line, and the cue persists after visiting History (Claude Chat side).

### 30. Account Sync Stuck After Switching webOS Accounts on Device (`SyncManager.js`)

**Problem:** Switching the device's signed-in webOS Account (sign out of account A, sign into account B) permanently broke `syncMode: "account"` sync with "Failed: Invalid or expired account token" — Sync Now, background push, and pull all failed, and there was no way to recover short of clearing app data.

**Root cause:** `WebOSAppStorage.isSignedIn()` (`webos-app-storage.js`) only checks "is *some* token cached in `localStorage`" — it never re-verifies that token still matches the account currently signed into the device. `SyncManager._ensureAccountAuth()` used that as a short-circuit: once any token was cached, `useDeviceAccount()` (the Luna-bus call that adopts the device's *current* account) was never called again. Meanwhile `org.webosarchive.webosaccount`'s `SignOutCommandAssistant` calls `device.php?m=deauthenticate` on sign-out, which **revokes that token server-side**. So the cached token wasn't just stale — the server had actively killed it, and nothing in Papyrus ever noticed or recovered.

**Fix:** `_ensureAccountAuth(callback, forceRefresh)` gained a `forceRefresh` param that bypasses the `isSignedIn()` cache and re-adopts the device's current account. All five account-mode entry points (`_accountPush`, `_accountPull`, `testAccount`, `pushSettings`, `pullSettings`) now detect `err.status === 401` from the storage call, call `_ensureAccountAuth(cb, true)` once, and retry the operation — self-healing after an account switch with no user action needed. Guarded by a single `isRetry` flag per call so a genuinely-dead account (no webOS Account signed in at all) still fails cleanly instead of looping.

**Note:** A device already stuck in this state before the fix needs the fixed `SyncManager.js` delivered (reinstall, or a live novacom `put` for dev-loop testing) — the retry logic can't help until the code that contains it is actually running.

---

### 31. Theme/Font Changes Reverted on Next Launch — Never Pushed to Account Sync (`BookReader.js`, `ContentNavigator.js`)

**Problem:** With `syncMode: "account"` enabled, changing theme or font size/type from the in-book controls (Font/Theme popups) worked fine for the rest of the session, but reverted to older values the next time the app was opened — on both webOS and the PWA.

**Root cause:** `Main.create()` unconditionally calls `PapyrusSyncManager.pullSettings()` on every launch, which overwrites any `SYNCED_SETTINGS` key in `localStorage["ereader_settings"]` with whatever was last **pushed** to the account server. But `pushSettings()` was only ever called from `Settings.saveAndClose()` (the Settings popup's OK button). `BookReader.saveFontSetting()` (theme/font swatches while reading) and `ContentNavigator.updateContentView`/`updateContentSort` (grid/list toggle, sort order) wrote straight to `localStorage` and never pushed — so the server's copy silently went stale the moment a user changed theme/font from the reader instead of the Settings popup, and the next pull stomped the local value back.

**Fix:** `BookReader.saveFontSetting()` and `ContentNavigator.updateContentView`/`updateContentSort` now call `PapyrusSyncManager.pushSettings()` after writing to `localStorage`, matching the pattern `Settings.saveAndClose()` already used. `pushSettings()` is already a no-op guarded by `syncEnabled && syncMode === "account"`, so this is safe to call unconditionally on every change, including WebDAV mode / sync-off (no network activity in that case).

**Lesson:** any write site for a key in `SyncManager.SYNCED_SETTINGS` must call `pushSettings()` — the automatic startup `pullSettings()` will otherwise clobber it on next launch. If a new synced setting is added, check every write site, not just the Settings popup.

---

### 32. Account Sync Exposed Book Titles in Plaintext as the Storage Key (`SyncManager.js`)

**Problem:** A user's downloaded account-storage export showed book progress *values* as unreadable scrambled blobs (as expected) but the storage *keys* as plain text, e.g. `"book:catcher_in_the_rye_jerome_david_salinger"` — the book title and author were fully readable on the shared server, which is more sensitive than the position/bookmark data the scrambling was protecting.

**Root cause — SDK design vs. our usage:** `webos-app-storage.js`'s own header is explicit: *"Values are SCRAMBLED... Do NOT store secrets... in app storage."* It only ever scrambles the *value* — `set(key, value, ...)` sends `key` to `storage.php` as plain text in the request body, and in fact uses the plaintext key itself as the salt for the value's XXTEA encryption (`recordKey(appId, dataKey)`), so the SDK's whole design assumes keys are non-secret identifiers like `"settings"`, not user content. The leak was entirely in **our own** `SyncManager.makeSyncKey()`, which built a human-readable `title_author` slug (or an ISBN-derived key, equally identifying via lookup) and handed it straight to the SDK as the literal storage key.

**Fix — reuse the SDK's existing value-scrambling primitives for the key too, nothing new invented:** `WebOSAppStorage.scramble`/`unscramble` are exported as static methods specifically so apps can use the raw primitive directly (`webos-app-storage.js` line ~568: *"Exposed for tests and for apps that want the raw primitives"*). `SyncManager._scrambledBookKey(syncKey)` calls `WebOSAppStorage.scramble(appId, _BOOK_KEY_SALT, syncKey)` with a fixed local-only salt (`"papyrus_book_key_v1"` — never transmitted, just needs to stay consistent) to turn the human-readable `syncKey` into the same `"v1:<base64>"` opaque format already used for values, prefixed with the harmless, non-identifying `"book:"` literal. Deterministic: the same title/author/identifier always scrambles to the same key, so pull needs no separate lookup step. `_accountPush`/`_accountPull` now use this scrambled key instead of `"book:" + syncKey`.

**Migration (no orphaned data):** on a `not_found` for the new scrambled key, `_accountPull` checks once for a record under the old plaintext key; if found, it adopts that value, re-saves it under the new scrambled key, and removes the old plaintext key from the server — self-healing per book on its next sync, same pattern as fix #14's identifier→legacy-key fallback.

**Scope:** Account-mode only. WebDAV mode keeps its readable `{syncKey}.json` filename — that backend is the user's own private server, so the filename isn't a third-party exposure the way the shared webOS Archive account-storage service is. The fixed `"settings"` key (reader prefs) was left untouched — it identifies a record type, not a user, so it isn't sensitive the way a book title is.

**Follow-up — `invalid_key` (HTTP 400) on every push/pull after the fix landed:** `WebOSAppStorage.scramble()` emits standard base64 (`+`, `/`, `=` padding) — fine for a *value*, but `storage.php` validates the `key` field against a stricter charset and rejected it outright. `_scrambledBookKey` now runs the scrambled string through the standard base64→base64url substitution (`+`→`-`, `/`→`_`, strip `=` padding) before use. Still the exact same `scramble()` call and bytes — just a key-safe text encoding of the output, not a new scheme. No matching decode step is needed anywhere: the key is always recomputed from title/author/identifier, never unscrambled back to plaintext.

---

### 33. Import Pipeline Rework — `concatArray` Was Quadratic (v1.6.0)

**Problem:** The same book imported in ~90 seconds on one run and 10–25 minutes on the next. It looked nondeterministic, which sent several sessions chasing the wrong things (chapter-break chunking, DB8 vs WebSQL, image handling). It was not random: cost was a function of book size in a way nobody had measured.

**Root cause — `concatArray` in `src/io/Bytes.js`.** The engine's most-used primitive (chapter output, plain-byte buffers, inflate output, tag buffers all accumulate through it) appended by filling **backwards**: it wrote `arrayTo[newLength-1]` first and worked down. That leading write lands far past the array's end, punching a block of holes, which makes the JS engine abandon the packed-array representation for a sparse/dictionary one — permanently, on an array that only ever grows.

| accumulated in 4KB pieces | backwards (old) | forwards (new) |
|---|---|---|
| 82 KB | 108 ms | 3 ms |
| 328 KB | 2,344 ms | 6 ms |
| 1.3 MB | **58,512 ms** | 31 ms (~1900×) |

Because the penalty scales with bytes *already* accumulated, short books were fine and long ones appeared to hang. **Never write to an array index beyond `length` before filling the gap — always append ascending.**

**Also fixed in the same pass:**
- **Imports are cancellable.** `app/common/ImportSession.js` (new) is a single-flight token; every deferred step in EpubReader/HTMLBook/Inflate is scheduled through `ImportSession.deferStep`. Previously *nothing* could stop a running import — the watchdog "abandoned" it by ignoring its callback while the chain kept parsing and writing for minutes, competing with whatever the user did next. Stacked zombie chains were the second-largest source of the apparent randomness.
- **Errors surface.** A step that threw used to vanish inside `setTimeout`, leaving the spinner forever. It now routes through `session.fail()` to a real error.
- **Silent truncation (data loss).** `HTMLBook.readFromReader` treated "nothing parsed in this chunk" as end-of-book, discarding the rest while reporting success — reproduced losing 5,078 bytes on a book with a large inline `data:` URI. It now steps over the oversized tag and continues.
- **Orphaned databases.** `dbName` embeds `Date.now()`, so re-importing stranded a full copy of the book's content (a device check found 30 databases / 107 MB, three copies of one book). Re-imports now purge the old DB; a registry (`ereader_dbs`) plus a delayed startup sweep reclaims future orphans. Pre-1.6.0 orphans predate the registry and are not reachable from JS — they need a manual cleanup.
- Import lock (no concurrent imports), multi-book queue no longer stalls on a timeout, cancelled imports no longer add themselves to the library later, and missing/broken images are negative-cached (one book referenced 36 zero-byte images 395 times, each costing a defer + a linear scan).
- **Performance:** a time-sliced trampoline replaces the ~10ms-per-step `defer()` floor, and buffer writes batch into one transaction per group. Combined with the `concatArray` fix, the portable work proxies dropped sharply — Star Trek 490→27 timers, Cognition in the Wild 2507→62.
- **UI:** the import dialog is modal (no scrim — see below) with a working Cancel button; a pre-flight sizes the book and shows an honest ETA.

**`scrim: false` is deliberate on the import dialog.** Commit `6841194` found that a modal/scrim popup can delay WebSQL work on webOS 3 until it closes. Blocking input does not require the scrim, so the dialog takes `modal: true, scrim: false`.

**Chapter breaks (fix #9-adjacent) are ON by default again.** Their apparent 10–20× import cost was this bug all along. Two rules now:
1. Boundaries are recorded at import **unconditionally**; the preference controls **display only** (`PageFitter.chapterBreaksEnabled`). Gating capture on the preference was a design bug — boundaries live in the book's stored metadata, so a book imported with the preference off had none, and enabling it later did nothing until re-import.
2. Books imported before build v204 have no stored boundaries and need one re-import.

**Instrumentation:** every import now logs one warn-level line, which is the whole diagnostic:
```
IMPORTSTATS status=ok file=Book.epub total=88.4s load=1.2s parse=31.0s cover=4.1s store=52.1s chunks=30 dbWrites=17
```
A `PREFLIGHT` line precedes it with chapter/text/image counts.

**Tests — run `./tools/run-tests.sh` after ANY import-path change.** See `tools/README.md`. It runs the real engine sources over a book directory (checking for silent truncation and re-opening each book from storage), a generated set of pathological books, and 16 cancellation/error assertions. It installs `jsdom` into `tools/node_modules` on first run (gitignored — this repo keeps `package.json`/`node_modules` out of git).

**It still cannot measure webOS speed** (fix #19's warning stands): old JavaScriptCore has very different per-operation costs from V8. Use the `timers` and `writes` columns as the portable proxies, then confirm wall-clock on device with the `IMPORTSTATS` line. Full analysis in `IMPORT-AUDIT.html`; phased implementation spec and status in `IMPORT-REWORK-PLAN.md`.


### 34. Dictionary Look-up Broke — dictionaryapi.dev's Origin Died; Now Proxied (`dictionary.php`, `Dictionary.js`)

**Problem:** Define mode stopped returning definitions. It looked intermittent — common words worked, most words hung and then reported "Couldn't reach the dictionary."

**Root cause — entirely upstream, nothing wrong with our code.** `api.dictionaryapi.dev`'s origin server stopped answering. Cloudflare kept serving whatever was already in its edge cache and timed out on everything else:

| request | result |
|---|---|
| `cat`, `glass`, `water`, `quixotic` | 200 in ~70ms, `cf-cache-status: HIT` |
| `thither`, `perambulate`, `xyzzy` | timeout → status 0 |
| `OPTIONS` (any word) | 522 (Cloudflare "origin unreachable") |

The proof is the `age` header on the successes: **up to 30 days** against the response's own `max-age=14400` (4 hours). Cloudflare was serving stale-on-error because it had not reached the origin in weeks. `hello` returned 200 on one test and timed out three minutes later — an entry aging out in real time. As the cache drains, everything fails.

**Ruled out** (each was checked, so don't re-chase them): TLS is fine — dictionaryapi.dev offers TLS 1.2 with the same Google Trust Services ECDSA chain as `appcatalog.webosarchive.org`, which account sync already talks to from a TouchPad. CORS on GET is `*`. `Dictionary.js` was behaving correctly; status 0 → one retry → "Couldn't reach the dictionary" is the right response to a dead origin.

**Fix — `dictionary.php` in the repo root**, deployed to `http://papyrus.wosa.link/dictionary.php`. `GET ?w=<word>` returns a **dictionaryapi.dev-shaped payload**, which is the point: `DefinitionPopup.js` needed no changes at all, and `Dictionary.js` only changed its URL. Sources, in order:

1. **Datamuse** (`api.datamuse.com/words?sp=W&md=d`) — WordNet glosses, plain text, tiny payloads.
2. **Wiktionary REST** — broader coverage; its HTML is stripped server-side so the device never parses markup.

Both were checked against the literary vocabulary that actually turns up in old books (whilom, bedizened, susurrus, ere, hast, gainsay, yclept) — Datamuse covered every one. Neither needs an API key.

**Why a proxy rather than just swapping the URL:** this is the second free API to die under this app (see the `accuweatherxml-proxy` project). webOS devices cannot be counted on to ever be updated again. When the next provider dies, that one server-side file changes and every installed copy keeps working.

**Swapping in a new provider (the whole point of the design).** If just *one* source
dies you may not have to do anything — the chain already falls through, and you'd
simply see `"source":"wiktionary"` in the responses. To add or replace one, write a
fetcher with the same signature and add a block to the "Upstreams" section:

```php
function fetch_whatever($word, $timeout, $userAgent) {
    // map the response into meanings[] -> {partOfSpeech, definitions[] -> {definition, example}}
    return array('reached' => true, 'entry' => make_entry($word, $meanings, 'whatever'));
}
```

`make_entry()` already emits the dictionaryapi.dev shape, so mapping the new source's
response is the only real work. Nothing else changes: no app edit, no `.ipk`, no PWA
redeploy, and installed webOS devices never notice.

**Keep `reached` and `entry` honest — this is the subtle one.** `reached => false`
means *could not connect*; `reached => true, entry => null` means *connected fine,
no such word*. A fetcher that reports `reached => true` for a dead upstream makes the
proxy return 404 "No definition found" instead of serving the stale cache — losing the
stale-serve safety net at exactly the moment it matters. Only `reached => false` on
every source triggers the stale/502 path.

After a swap, `rm -rf cache/dictionary` so you aren't serving up to 30 days of the old
provider's definitions. It rebuilds on demand.

**The proxy will not tell you a provider is dying.** It handles it per-word, but the
failure signature we hit (some words instant, others timing out) is only visible if
someone looks. For early warning instead of a user report, hit a deliberately obscure
word on a cron and alert on non-200 — a common word may still be cached upstream and
look healthy while everything else is broken.

**`http` on webOS is deliberate**, at the maintainer's direction: TouchPads never patched for modern TLS can still reach it, and definitions are public, non-personal data. On PWA/desktop `Dictionary._baseUrl()` uses the page's own scheme instead — the PWA is served from this same host, so the request stays same-origin, and an `http://` call from an `https://` page would be blocked as mixed content.

**Do NOT emit CORS headers from `dictionary.php`.** nginx on papyrus.wosa.link already sends `Access-Control-Allow-Origin: *` for this host; a second one from PHP produces a duplicate header, and browsers reject a CORS response carrying two ACAO values — which fails in a way that looks exactly like a network error. There is a `$SEND_CORS_HEADERS` flag (default `false`) for deploying somewhere without server-level CORS.

**Two real word-normalization bugs fixed in the same pass** (both pre-existing, both silently returned the *wrong* word rather than failing):
- **Accents were stripped.** The old `[^a-z0-9'\-]` whitelist turned `naïve` into `nave` — the body of a church. Both upstreams handle accented words natively, so both ends now use a blacklist, matching the `[A-Za-z0-9À-ɏ'\-]` class `EpubRenderer._expandWord` already uses to find the word.
- **Typographic apostrophes missed.** ePubs typeset apostrophes as U+2019, and Datamuse indexes only the ASCII form: `o'clock` hits, `o’clock` misses entirely, and `don’t` quietly matched the unrelated entry for `dont`. Both ends now fold U+2018/2019/02BC/2032 to `'` and U+2010/2011 to `-`.

**Caching:** definitions are immutable, so hits are cached on disk for 30 days (misses 7, so a transient upstream failure doesn't stick). If every upstream is unreachable the proxy serves a **stale** entry rather than an error — the one thing dictionaryapi.dev's CDN got right. A read-only or missing `cache/` directory is not fatal; it just stops caching. `cache/` is gitignored.

**Verified** against live upstreams via `php:8.3-cli` (no PHP on the dev Mac — used podman): Datamuse path, Wiktionary fallback with HTML stripping, 404, 502 when all upstreams are dead, stale-serve, `OPTIONS` → 204, and rejection of empty/overlong/traversal/injection input. The real `Dictionary.js` was then driven end-to-end through an XHR shim, including tapped words that arrive with surrounding punctuation (`"Thither."`, `"“Beautiful,”"`).

**Deploy:** `dictionary.php` must reach the webserver, and the app needs a `build.sh` bump + PWA redeploy (watch for a stale service worker, fix #15). Server-side sanity check:
```bash
curl "http://papyrus.wosa.link/dictionary.php?w=hello"      # 200, source=datamuse
curl -i "http://papyrus.wosa.link/dictionary.php?w=zzzqq"   # 404
```


### 35. Two-Page Layout (`EpubRenderer.js`, `PageFitter.js`, `common.css`, `Settings.js`)

**Kindle had it natively.** The original Kindle app's two-page landscape view lived inside the closed KRF plugin (`plugin_kcf` exports `RenderingSettings::setColumnCount` and `EBookView::set_column_count`), and its JS only resized the plugin on rotation. There was no JS to port, so this is a new implementation on the pReader engine.

**Model: a spread is two PageFitter pages.** In two-page mode the renderer fits two consecutive pages and shows them in two absolutely positioned `.epub-spread-page` halves. `pageFitter.currStart` = left page start and `currEnd` = right page end, so everything that reads position (bookmarks, high-water mark, sync, progress, preload cache) treats the spread as one page with no changes. All fitting goes through `fitCurr`/`fitNext`/`fitPrev`, which pass straight through to `getCurrPage`/`getNextPage`/`getPrevPage` in single mode. Going back fits the right page and then the left page backward. If only one page is left before the start of the book, it re-fits the opening spread forward so page 1 is on the left.

**Balance each page before composing (`_balanceHtml`).** Book `<div>`/`<hN>` tags pass through to page HTML, so a page can end inside an open `<div>` or start with a stray `</div>`, usually at a chapter boundary. Concatenated raw into the spread string, that nested the right half inside the left (or closed the left early) and piled both pages onto the left half. Each page is round-tripped through a detached element's `innerHTML` before wrapping. Don't remove it.

**Measuring width must equal display width.** `applyLayoutMode()` sizes both offscreen nodes to exactly one page (`(containerWidth - 60) / 2`, padding zeroed). Single mode clears those inline styles back to the stylesheet. Widths are inline px because webOS WebKit has no `calc()`. CSS multi-column was deliberately NOT used: PageFitter measures `offsetHeight`, which columns break, and old WebKit's `-webkit-column` support is unreliable.

**When it applies:** the setting is on AND the window is book-shaped and big enough: page container ≥ `TWO_PAGE_MIN_WIDTH` (560px), window height ≥ `TWO_PAGE_MIN_HEIGHT` (500px), and width/height ≥ `TWO_PAGE_MIN_ASPECT` (0.8). Measured cases:
- TouchPad landscape (964px container, 1.37): two pages.
- Galaxy Z Fold 2/3/4 opened, either way up (708×834 viewport at default zoom, 614px container, 0.85): two pages, 287px each.
- TouchPad/iPad upright (0.75): one page.
- Fold cover screen (317×816) and phones (~0.4): one page.
- Phones sideways (under 500px tall): one page; too few lines.

Under 800px the gutter narrows from 60 to 40px (`SPREAD_GUTTER_NARROW`). The Fold numbers come from the Pixel emulator with `adb shell wm size 1768x2208` / `832x2268` and `wm density 420`; Samsung's screen-zoom setting changes them. Folding or unfolding changes the width, so the resize handler re-lays out and keeps the position. The mode is re-decided in `refreshPage()`, which every re-render path goes through (open, rotate/resize, font change, jump). `Main.handleSettingsClosed` → `relayoutIfNeeded()` applies a toggle mid-book.

**Image cap:** PageFitter's hard-coded 900px max image width is now `min(900, maxImageWidth)`, set by the renderer to the real page width in both modes. This keeps images inside half a spread, and on phones they no longer clip. It is a display-path change only and the import path is untouched.

**Not synced** (like `chapterPageBreaks`): it depends on the device's shape.

**Verified:** spread navigation logic (start, end, partial last spread, jump, single page before a jump) was tested against a mock paginator. The real layout was checked in Safari via a WebDriver harness: no clipping in either half, and landscape → portrait → landscape flips mode and keeps position. **Not yet verified on a TouchPad.** Each turn costs two fits instead of one, so check that turns still feel instant once the preload has run.


### 36. Page Curl Animation (`EpubRenderer.js`, `common.css`)

The Kindle app's page curl was native (`PageCurl` in the KRF plugin), so this is new code. A first version used a stiff 3D hinged panel (Web Animations). It was replaced because going back read as a forward flip and it had no curl.

**Gate (`supportsPageFlip`)**: not `window.PalmSystem`; `CSS.supports` clip-path `polygon()` (or `-webkit-`); `requestAnimationFrame`; and no `prefers-reduced-motion` (checked every turn). Basic reading mode means no animation at all. Everything else gets the `page-turning` fade, unchanged.

**Geometry (`_renderCurl`, run each frame from rAF)**: the turning page is the region `[px, px+w] x [0, H]` (the whole renderer, or the right half hinged at the spine in two-page mode). Its bottom-right corner O is dragged along a shallow arc to its mirror across the hinge. The fold is the perpendicular bisector of O and the corner's current position C. Then:
- **Front:** the unfolded part of the page is clipped with `clip-path: polygon(...)` (Sutherland–Hodgman against the fold's half-plane).
- **Flap:** the folded part is a reflection across the fold, squeezed toward it mid-turn (`I - (1+s) n nᵀ`) so it reads as curving paper. One-page mode shows a faint mirrored ghost of the page's own text on the flap. Two-page mode shows the next left page, unmirrored, by composing with a reflection across the spine.
- **Shading layers:** two divs with CSS `linear-gradient`s, positioned in the fold's own coordinates (`_placeShade`: `matrix(n, t, M)`, u along the fold's normal) and clipped like the sheets. One paints the crease and curl highlight on the flap, the other the shadow cast on the page being uncovered (faded out as the page lands).
- **Do NOT use a `<canvas>` for the shading.** The first curl drew it on a full-screen canvas. On Android (WebView 133, emulator) the canvas left stale frames on screen, so bands of old shadows piled up over the new page for about a second. A screen recording showed that hiding the canvas fixed it completely, while the clip-path layers repaint fine.

**Direction**: every turn is X → Y. Forward is old → new, with progress 0 → 1. Back is new → old played 1 → 0, so the page returns from the left like a real book.

**DOM**: the real container already shows the NEW page (`displayPage` runs first, so position, events and preload are exactly as with no animation). The stage holds full-renderer sheets that are `cloneNode(false)` copies of the container, so the inline font and theme styles come along, at its real offsets. The stage is removed at the end.

**Interrupting**: a tap during a turn calls `finishFlip()` (cancels rAF, removes the stage) and turns again, so fast readers are never slowed down. `displayPage` and `resetAnimation` also finish any turn in progress.

**Verified** in Safari via WebDriver (slowed-down frames: single and two-page, both directions; stage removed; no page errors). On the Android emulator it was checked with `adb shell screenrecord` frame-by-frame while turns were driven over WebView DevTools (`adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>`). **Not verified on real low-end Android hardware.** The stage can paint over the toolbars if a turn starts while they're showing.


### 37. Popups Wider Than the Screen Slid the Whole App; Toggles Flipped Twice (`index.html`, `Settings.js`, `webos-compat.js`)

**Symptom (Android/PWA):** swiping in Settings sometimes moved the whole app partly off screen, toolbars gone, and only a restart brought it back.

**Cause:** the Settings popup was a fixed 400x560 (about 448x608 on screen), wider than a phone (360px) and taller than a phone held sideways. When content is bigger than the screen, Chrome makes the layout viewport bigger than the screen too (`innerWidth` 408 against `visualViewport.width` 360). A swipe that Enyo's scroller doesn't fully take then **pans the visual viewport** (`visualViewport.offsetTop` 92px). No element scrolls, so `overflow: hidden` doesn't stop it and the page can't undo it.

**Fix, three parts:**
1. **Viewport meta** pins the scale: `minimum-scale=1.0, maximum-scale=1.0, user-scalable=no`. The layout viewport can no longer outgrow the screen. Side effects: no pinch-zoom (the app has font controls), and iOS no longer zooms in on focused fields.
2. **`Settings.fitToScreen()`** shrinks the popup to the window (12px margins) on open and on resize/rotate. The list gets the height the title and OK row leave (`FIXED_ROWS` 80), capped at the original 450. Measured: the popup renders 48px larger than its style width/height (border; the padding falls inside), hence `CHROME: 48`. TouchPad and desktop keep 400x560. **Any new popup must fit a 360x692 screen**: `epubPickerPopup` (500px) is only shown on webOS, so it was left alone.
3. **Stray-scroll guard** (`webos-compat.js`, modern browsers only): the browser can scroll an `overflow:hidden` box to bring a focused field above the keyboard, and nothing scrolls it back. Any native scroll offset on an element that isn't `overflow: auto/scroll` is reset; while a text field has focus it waits until focus leaves. Only `DefinitionPopup` scrolls natively on purpose; Enyo scrollers use transforms.

**Toggles flipped twice (Android, likely iOS):** one tap on a Settings toggle turned it on and straight back off. `enyo.iphoneGesture.touchend` sends a synthetic click, then the browser sends its own trusted mousedown/mouseup/click, because the touch listeners are passive (fix #17). Fix #17 filtered that per widget (BasicPopup, Button, BookReader); ToggleButton had no filter. A hook at the front of `enyo.dispatcher.features` drops a trusted mousedown/mouseup/click within 500ms of `_lastSyntheticTime`, so Enyo never sees the duplicate. Plain DOM listeners (the PWA menu button) still get the browser's click; desktop mouse clicks never set `_lastSyntheticTime`. This started in `webos-compat.js` and went upstream as the SDK's Enyo patch 0019, which also lets dblclick through; Papyrus's copy and the per-widget checks were then removed (see the note on fix #17).

**Verified** on the Android emulator (WebView DevTools plus `adb shell input`): swipes in Settings in both orientations leave `visualViewport` at 0,0; the popup refits on rotation; toggles flip once per tap and save; OK, opening a book, page-turn taps, the toolbar, the Book menu and its items, and the menu button all still work. **Not verified on iOS.**

---

## Implementation Status

### Completed
- [x] ePub parsing and rendering
- [x] Page navigation (tap zones)
- [x] Font size and typeface controls
- [x] Theme switching (white/sepia/black)
- [x] Reading position persistence
- [x] Table of Contents panel
- [x] Search within book
- [x] Cover image extraction
- [x] Multi-select file import with progress
- [x] Optional page turn animation
- [x] Blank page auto-skip
- [x] Settings persistence fix
- [x] Loading spinner for book opening
- [x] About dialog
- [x] Dogear bookmark button
- [x] FileMgr integration for reliable file import
- [x] iOS Safari file import (viewport-fit fix + overlay cleanup)
- [x] PWA install support
- [x] ePub `dc:identifier`-based sync key (cross-platform consistent)
- [x] Namespace-aware ePub metadata parsing (multi-title disambiguation)
- [x] Service worker self-caching fix (iOS) + HTTP cache fix (all browsers)
- [x] Popup menus stay open on Chrome / iOS Safari (isTrusted duplicate-event filter)
- [x] WebDAV sync reliability: 423-locked retry + status-0 retry for push
- [x] `<font>` tag override: font face/size controls now work on old table-layout ePubs
- [x] Excessive `<br/>` spacing collapsed: old PDF-converted ePubs no longer waste a third of each page on whitespace
- [x] Share Page from Book menu (webOS email / Web Share API / mailto fallback)
- [x] Pop-balloon popup white rectangle fixed on webOS (theme class propagation + `-webkit-border-image: none`)
- [x] Search within book wired end-to-end (toolbar → panel → EpubRenderer, re-entrancy guard)
- [x] Furthest read position bookmark (high-water mark, never moves backward)
- [x] Oversized image skip: ePubs with large covers (>1MB) now import in normal time on webOS
- [x] Enyo package size: removed unused g11n locale data (phone/address/name) and test images (~2.6MB savings)
- [x] Dictionary look-up (Define mode): tap a word to define it (geometric hit-test, tapped-word highlight, webOS font caveats handled)
- [x] Dictionary proxy (`dictionary.php`): survives the death of any one provider; fixed accented words and typographic apostrophes silently defining the wrong word
- [x] Import pipeline rework (v1.6.0): quadratic `concatArray` fixed, imports cancellable, errors surfaced, silent truncation fixed, orphaned DBs reclaimed, ~18-40x fewer scheduler round-trips
- [x] Import regression suite (`tools/run-tests.sh`) — real books, generated pathological books, cancellation/error assertions
- [x] Chapter breaks: start each chapter on a new page (on by default; boundaries always recorded at import, preference controls display)
- [x] Two-page layout on wide landscape screens (optional, off by default)
- [x] Page curl animation on PWA/Android/desktop (fade kept on webOS)
- [x] Discuss in Claude (optional, off by default): hands prev/current/next page + title/author to the Claude Chat app as hidden context via `applicationManager/launch` on webOS, or opens claude.ai with a prefilled prompt on PWA/desktop; gated by the Enable AI Features setting

### Not Yet Implemented
- [ ] Location slider navigation
- [ ] Text selection for highlights
- [ ] Highlight/annotation editing UI
- [ ] Smooth scroll mode (getTriplePage)
- [ ] Reading statistics

---

## Reference: Original Apps

### Kindle Beta App (Enyo UI)
- Framework: Enyo 0.10
- Used native C++ plugins (KRF, KCF) for rendering and Amazon sync
- We kept the UI, replaced native plugins with JavaScript

### pReader App (Mojo UI)
- Framework: Mojo (older webOS framework)
- Pure JavaScript ePub engine
- We extracted the rendering engine (`src/` directory)

---

## Git Repository

```
origin: git@github.com:codepoet80/webos-papyrus-ereader.git
```
