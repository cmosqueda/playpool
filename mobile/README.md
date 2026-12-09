# PlayPool Mobile

This Expo SDK 58 workspace includes catalog browsing and search, title details, an offline library, and two smoke checks for Android and iOS.

## Run a development build

Run these commands from the repository root. Expo SDK 58 requires Node.js 22.13 or newer.

```sh
npm install
npm run android --workspace @playpool/mobile
npm run ios --workspace @playpool/mobile
```

Run the command for the platform you want to test. Android builds require the Android SDK and Java. Local iOS builds require macOS and Xcode. Append `-- --device` to select a physical device. After installing a development build, start Metro with `npm run dev:mobile`.

Copy `.env.example` to `.env.local` inside `mobile/` and set `EXPO_PUBLIC_PLAYPOOL_API_URL` to the origin of your existing PlayPool deployment. It is a public URL, so keep API keys in the existing server environment. Restart Metro after changing this value.

For local API testing, run `npm run dev:server` from the repository root. The Android emulator can use `http://10.0.2.2:3001` with a Metro development bundle, and the iOS simulator can use `http://localhost:3001` when the API runs on the same Mac. For a physical Android device connected by USB, run `adb reverse tcp:3001 tcp:3001` and set the API origin to `http://127.0.0.1:3001`. The embedded Android debug APK also accepts that loopback URL. Use HTTPS for a deployed API.

## Smoke checks

- Tap **Check connection** and confirm the app reports that the PlayPool API is reachable.
- Open **Browse** while online. Search for a title, open its details, and add it to your watchlist. Force-close the app, turn on airplane mode, and repeat the same browse or search and title selection. Previously loaded results should show their last-updated timestamp and the saved title should remain in Library.
- Open **HLS playback check** and play the Apple HLS sample. Confirm audio and video play, pause, and stop after navigating back. Repeat on Android and iOS.
- In airplane mode, open **Library** and add a watchlist title. Add it to a playlist, save an episode for a series, log playback progress, and save an HTTPS stream URL. Change a playback preference, then force-close and reopen the app to verify the changes persist.
- Run `npm run typecheck --workspace @playpool/mobile` to check the mobile app and its imports from `shared/`.

## Offline library

The app opens `playpool.db` at startup and applies the bundled Drizzle migrations. Rebuild an older development client using the Android or iOS command above to pick up the current native modules.

Save a title from its catalog detail screen, or add one by hand in Library. Entering the optional TMDB or AniList ID uses the same media ID as PlayPool web. Episodes and watch positions use the media ID, season, and episode as their key. Use a watchlist title's **Save episode** or **Log progress** action to add a record. The playback preferences are saved locally for the upcoming player integration.

## Catalog cache

TanStack Query persists up to 100 recently loaded browse pages, search pages, and title or season details in Expo SQLite's key-value store for up to seven days. Queries become stale after five minutes and can refresh when the app returns to the foreground, reconnects, or you pull to refresh. Previously viewed artwork can be restored from the image cache when it is still available.

After editing the SQLite schema, run `npm run db:generate --workspace @playpool/mobile -- --name describe_change` from the root. Include the generated files in `mobile/migrations/` with the schema change.

## Playback

The watch screen (`/watch`) plays direct HTTPS HLS streams you save in **Library → Streams**, using `expo-video` with native controls plus play/pause and ±10 s buttons.

- **Start playback:** press **Play** on a saved stream, or **Play** on a movie or episode in title details (this saves the title to your watchlist and asks you to pick a stream). **Resume** in Library → History reopens the last episode.
- **Resume:** the position is saved every 5 seconds, on pause, when the app goes to the background, and when you leave the screen. Titles use the library's per-episode progress; standalone streams use a per-stream position in Expo SQLite's key-value store. Reopening seeks to the saved position and shows **Start over**. Positions within 10 seconds of the end, or finished streams, restart from the beginning.
- **Errors:** a stream that fails or does not load within 20 seconds shows "This stream is unavailable" with **Try again**.

Smoke check on a physical device: save the Apple sample stream URL, play it for ~30 s, force-close the app, reopen, and press Play or Resume; playback should continue near where you left. Then save a bad URL and confirm the error appears. Auto-next episode, subtitles, and PiP are not part of this phase.

## Backup import and export

**Library → Backup** imports PlayPool web backups (v1 and v2 JSON) and exports the mobile library as a v2 file that web can import. These screens use `expo-document-picker`, `expo-file-system` and `expo-sharing`, so rebuild the development client once (`npm run android` / `npm run ios`).

- **Validate first:** the whole file is parsed and checked (version, entry shapes, media types, size limit of 8 MB) before anything is written. An invalid file shows an error and leaves the library unchanged. Writes run in one SQLite transaction.
- **Merge by stable IDs:** titles, watchlist rows, playlist items, saved episodes and streams that already exist are kept. Playlists with the same ID take the newer name and description. Watch history and per-episode progress are replaced only when the imported entry is newer. Importing the same file twice changes nothing.
- **Skipped:** saved streams that are not HTTPS are skipped and counted in the result message. Web-only preferences are ignored; only preferred audio and auto-next are imported.
- **Tests:** `npx vitest run` from the repo root covers the validator (`src/lib/__tests__/backup.test.ts`).

## Mobile UI

The layout follows the PlayPool web app's phone view: Opal Blue tokens in `src/theme.ts`; a header with circular menu and settings buttons; a bottom dock (Home, Explore, Search, Library) in `src/app/(tabs)/`; a swipeable hero, Continue watching cards and poster rails on Home; a poster grid with bookmark buttons in Explore and Search; and a backdrop-first title screen with episode rows. Icons come from `@expo/vector-icons`, and gradients are drawn with stacked translucent views, so no extra native rebuild is needed for the redesign.
