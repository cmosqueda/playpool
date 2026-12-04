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

PlayPool implements a **4-layer defense-in-depth** strategy to mitigate pop-ups, tab hijacks, and injected ads from third-party streaming iframes:

1. **Strict Iframe Sandbox (Default ON):**
   - Applies `sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"` while deliberately **omitting** `allow-popups`, `allow-popups-to-escape-sandbox`, `allow-top-navigation`, `allow-modals`, and `allow-downloads`.
   - The browser engine itself blocks ad popups and top-level redirects at the frame boundary.
   - Includes an instant **Strict ↔ Balanced** toggle per player in case an embed mirror uses anti-sandbox detection and refuses playback.
2. **Hardened HTTP Headers (`vercel.json` + Express middleware):**
   - `Content-Security-Policy` locks `frame-src` exclusively to approved embed origins (`vidlink.pro`, `vidfast.pro`, `cinesrc.st`, `www.2embed.cc`, `vidsrc.me`, `vidsrc.to`, `vidsrc.sh`), plus `object-src 'none'`, `frame-ancestors 'self'`, `base-uri 'self'`.
   - `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, and restrictive `Permissions-Policy`.
3. **Origin-Validated `postMessage` & Host Guards:**
   - Watch-progress listeners drop any `postMessage` event whose `event.origin` is not in the allowlist and validate payload types before saving to IndexedDB.
   - Installs a host-level `window.open` guard and optional `beforeunload` navigation-hijack confirmation when running in Balanced mode.
4. **Native `hls.js` Ad-Free Path & Complementary Recommendations:**
   - Direct `.m3u8` playback via `hls.js` eliminates third-party iframes completely.
   - When using Balanced mode on anti-sandbox mirrors, pair with **uBlock Origin / Brave Shields** (desktop) or **AdGuard DNS / NextDNS** (mobile/TV) since browsers forbid parent pages from mutating scripts inside cross-origin iframes.

---

## Deploying to Vercel

1. Push this repo to GitHub/GitLab/Bitbucket and import it into Vercel.
2. Vercel automatically reads `vercel.json` (builds Vite static assets to `dist/` and deploys `api/index.ts` as a serverless Express API).
3. Add `DATABASE_URL` and `TMDB_API_KEY` in Vercel Project Settings → Environment Variables.
