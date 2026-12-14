# PlayPool

A Vercel-ready video streaming web app for browsing and watching **Movies**, **TV Series**, **Anime (with AniList SUB/DUB switching)**, and **Direct HLS.js (`.m3u8`)** streams—with **zero user accounts** (all user data saved locally in browser **IndexedDB** + **localStorage**) and a built-in **Ad & Popup Shield**.

## Tech Stack
- **Frontend:** React 19, Vite, Tailwind CSS v4, TanStack Router, `hls.js`, Dexie (IndexedDB)
- **Backend:** Node.js + Express (`api/index.ts` for Vercel Serverless + `server/dev.ts` for local dev)
- **Database & ORM:** Neon PostgreSQL (`@neondatabase/serverless`) + Drizzle ORM (`drizzle-orm/neon-http`)
- **Metadata:** Live **AniList GraphQL API** (works with no API key) + **TMDB API** (with curated mock fallback until you add `TMDB_API_KEY`)
- **Embed Sources:** `vidlink.pro`, `vidfast.pro`, `cinesrc.st`, `www.2embed.cc`, `vidsrc.me`, `vidsrc.to`, `vidsrc.sh` + native `hls.js` player

---

## Quick Start (Works Immediately Without API Keys)

```bash
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Express API: `http://localhost:3001/api/health`

Out of the box:
- **Anime** loads live from AniList GraphQL with **SUB/DUB** support.
- **Movies & Series** load from curated seed entries containing real TMDB IDs.
- **HLS.js Studio** comes preloaded with public adaptive `.m3u8` streams and supports saving custom URLs locally.

## Android and installable web app

### Capacitor Android app

Capacitor bundles the Vite frontend into the PlayPool Android app (`com.cmosqueda.playpool.capacitor`, displayed as **PlayPool Capacitor**). The app adds a native splash, edge-to-edge system bars with an immersive player, orientation lock, a WebView ad shield and navigation guard, and backup export through the Android share sheet.

Development (Android Studio, SDK 36, Gradle JDK 21):

```sh
npm run android:sync   # build the web app and copy it into android/
npx cap open android
```

The app calls `https://playpool-stream.vercel.app` by default; set `VITE_PLAYPOOL_API_ORIGIN` in `.env.local` for a staging API. The deployed API must list `https://localhost` in `CORS_ORIGIN`.

#### Signed Android releases

The release script reads `%USERPROFILE%\.playpool\keystore.properties`. Reuse the signing key for your existing Capacitor APKs so users can install updates. For a first release, create the `.playpool` directory in your user profile and generate a key with JDK 21.

```powershell
keytool -genkeypair -v -storetype PKCS12 -keystore "$env:USERPROFILE\.playpool\release.keystore" -alias playpool -keyalg RSA -keysize 2048 -validity 10000
```

Create `keystore.properties` in that directory with the keystore's absolute path and credentials. Keep the key and properties outside the repository.

```properties
storeFile=C:/Users/<you>/.playpool/release.keystore
storePassword=...
keyAlias=playpool
keyPassword=...
```

Set `JAVA_HOME` and `ANDROID_HOME`, or pass `-Tools` with the path to a directory containing `jdk` and `sdk`. The script defaults to `C:\at` when it exists.

```powershell
powershell -File scripts/release-android.ps1 -VersionCode 2
```

Raise `-VersionCode` on every release. The APK is written to `android/app/build/outputs/apk/release/`. Add `-Bundle` to also build an Android App Bundle. Icons and splash screens are generated from `assets/branding/` with `node scripts/generate-android-assets.cjs`. See the [Android device checklist](docs/android-qa.md) and the [Expo library migration guide](docs/migrating-from-expo.md).

For a new Android release, bump the version in `package.json` and `package-lock.json`. Publish the signed APK as `PlayPool-Android.apk` on the latest GitHub release with the tag `android-v<version>`. Settings uses that tag to check for Android updates and downloads the APK from the latest release. The web version check reads `version.json`, which Vite generates for each deployment.

### Installable web app (PWA)

The browser build registers a service worker (app shell plus recently viewed catalog data and posters, available offline) and offers an install button in Settings. It is disabled inside the Android app.

---

## Connecting Neon PostgreSQL & TMDB (Optional / Production)

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Add your keys:
   - `DATABASE_URL` — your Neon PostgreSQL connection string
   - `TMDB_API_KEY` — your free TMDB v3 API key
3. Push the Drizzle schema and seed Neon:
   ```bash
   npm run db:push
   npm run db:seed
   ```

---

## Popup & Injected Ad Security Plan

PlayPool combines **in-app browser hardening** with a **bundled Chrome MV3 Extension & Tampermonkey Userscript** so Chrome/Edge/Safari/Firefox users get Brave-level ad blocking without breaking playback on any mirror:

1. **Bundled Chrome MV3 Extension v2.0 (`extension/playpool-shield/`) & Tampermonkey Userscript (`public/playpool-shield.user.js`):**
   - **Tab-level popup & redirect killer (`background.js`):** Tracks active PlayPool tabs and instantly auto-closes any third-party popup/pop-under tab spawned by *any* nested embed iframe—even brand-new rotating ad domains.
   - **100-rule MV3 `declarativeNetRequest` static ruleset:** Blocks ad, pop-under, tracker, VAST, and anti-devtool domains before requests fire.
   - **Universal PlayPool-scoped nested iframe shield (`embed-shield.js`):** Uses `location.ancestorOrigins` so it runs inside every nested player iframe without touching unrelated websites—patching `window.open`, `about:blank` iframe `contentWindow.open`, `<form target="_blank">`, `pointerdown`/`mousedown` redirects, `fetch`/`XHR` ad & VAST calls, and invisible click-trap overlays.
   - **Multi-Source Subtitle Extractor & Interactive Document PiP (`PiP + CC`):** Captures `.vtt`/`.srt` files, `video.textTracks`, and live DOM captions; detects intros via player Skip buttons + AniSkip API + episode heuristics; and streams live video into Chrome's Document PiP window with **Subtitles (track switcher + size), Skip Intro, Play/Pause, Draggable Scrubbing, -10s/+10s/+85s Jumps, and Playback Speed (0.5x–2x)**.
   - Downloadable directly in-app from the player Shield bar or Settings (`/playpool-shield-extension.zip` and `/playpool-shield.user.js`).
2. **Strict Iframe Sandbox & Optional Credentialless Isolation (In-App Hardening):**
   - Applies `sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"` while deliberately **omitting** `allow-popups`, `allow-popups-to-escape-sandbox`, `allow-top-navigation`, `allow-modals`, and `allow-downloads`.
   - Includes instant **Strict ↔ Balanced** toggle, opt-in Chrome `credentialless` isolation (off by default for max compatibility), and per-source sandbox compatibility indicators.
3. **Hardened HTTP Headers (`vercel.json`, Express middleware & Vite dev server):**
   - `Content-Security-Policy` locks `frame-src` exclusively to approved embed origins (`vidlink.pro`, `vidfast.pro`, `cinesrc.st`, `www.2embed.cc`, `vidsrc.me`, `vidsrc.to`, `vidsrc.sh`), plus `object-src 'none'`, `frame-ancestors 'self'`, `base-uri 'self'`.
   - `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, and tightened `Permissions-Policy`.
4. **Origin-Validated `postMessage`, Host Guards & Pop-under Hijack Detection:**
   - Watch-progress listeners drop untrusted `postMessage` senders before saving to IndexedDB.
   - Installs a host-level `window.open` guard, `beforeunload` navigation-hijack confirmation, and a **Focus/Pop-under Hijack Detector** in Balanced mode.
5. **Native `hls.js` Ad-Free Path:**
   - Direct `.m3u8` playback via `hls.js` eliminates third-party iframes completely.

---

## Deploying to Vercel

1. Push this repo to GitHub/GitLab/Bitbucket and import it into Vercel.
2. Vercel automatically reads `vercel.json` (builds Vite static assets to `dist/` and deploys `api/index.ts` as a serverless Express API).
3. Add `DATABASE_URL` and `TMDB_API_KEY` in Vercel Project Settings → Environment Variables.
