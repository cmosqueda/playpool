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

PlayPool implements a **5-layer defense-in-depth** strategy to mitigate pop-ups, overlays, tab hijacks, and injected ads from third-party streaming iframes—including zero-install hardening for Chrome:

1. **Sanitized Proxy Shield Mode (Experimental / Beta):**
   - Routes allowlisted embeds through `/api/embed/proxy`, strips ad `<script>` / `<iframe>` / meta-refresh tags server-side, and injects a `document_start` runtime blocker (`window.open` fake-window stub, `fetch`/`XHR`/beacon ad-domain filter, dynamic script guard, `MutationObserver` click-trap overlay killer, and anti-adblock/anti-devtool neutralization).
   - Runs inside an **opaque-origin sandbox** (`allow-scripts allow-forms allow-presentation`, omitting `allow-same-origin`) so third-party code can never read PlayPool's IndexedDB, localStorage, or parent DOM, and automatically falls back to Direct mode if a provider blocks proxying.
2. **Credentialless Strict Iframe Sandbox (Default ON):**
   - Applies `sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"` plus Chrome 110+ `credentialless` isolation while deliberately **omitting** `allow-popups`, `allow-popups-to-escape-sandbox`, `allow-top-navigation`, `allow-modals`, and `allow-downloads`.
   - Includes instant **Proxy ↔ Strict ↔ Balanced** switching per player, plus per-source sandbox compatibility badges.
3. **Hardened HTTP Headers (`vercel.json`, Express middleware & Vite dev server):**
   - `Content-Security-Policy` locks `frame-src` exclusively to approved embed origins (`vidlink.pro`, `vidfast.pro`, `cinesrc.st`, `www.2embed.cc`, `vidsrc.me`, `vidsrc.to`, `vidsrc.sh`), plus `object-src 'none'`, `frame-ancestors 'self'`, `base-uri 'self'`.
   - `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, and tightened `Permissions-Policy`.
4. **Origin-Validated `postMessage`, Host Guards & Pop-under Hijack Detection:**
   - Watch-progress listeners drop any untrusted `postMessage` sender and validate payload types before saving to IndexedDB.
   - Installs a host-level `window.open` guard, optional `beforeunload` navigation-hijack confirmation, and a **Focus/Pop-under Hijack Detector** in Balanced mode that alerts when a click triggers a background tab switch.
5. **Native `hls.js` Ad-Free Path:**
   - Direct `.m3u8` playback via `hls.js` eliminates third-party iframes completely.

---

## Deploying to Vercel

1. Push this repo to GitHub/GitLab/Bitbucket and import it into Vercel.
2. Vercel automatically reads `vercel.json` (builds Vite static assets to `dist/` and deploys `api/index.ts` as a serverless Express API).
3. Add `DATABASE_URL` and `TMDB_API_KEY` in Vercel Project Settings → Environment Variables.
