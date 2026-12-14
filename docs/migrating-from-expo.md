# Moving your library from the Expo app to the Capacitor app

The Expo app has been retired. If you still have it installed, export your library as a PlayPool v2 JSON backup before uninstalling it. The Expo app stores its library in SQLite, and the Capacitor Android app stores its library in IndexedDB.

1. In the **Expo app**: Library → Backup → Export. Save or share the `.json` file somewhere you can reach from the
   new app (Files, Drive, or send it to yourself).
2. Install the **Capacitor app** alongside the Expo app.
3. In the Capacitor app: Library → (+) → Import backup, and pick the file.
   - Imports **merge** by ID. Playlists and watch history use the newer timestamp. Existing per-episode positions on
     the device are kept. Backup preferences are applied during import.
   - The import reports entries it skips. Saved stream URLs must start with `http://` or `https://`.
4. Check Library (watchlist, playlists, saved episodes, history, saved streams) and Settings (theme, audio, auto-next).
5. Only then uninstall the Expo app.

To back up the Capacitor app: Library → (+) → Export backup opens the Android share sheet, so you can save the file to
Drive or Files. Do this before uninstalling or clearing the app's storage, which erases its data.

## Android application IDs

| | Expo | Capacitor |
|---|---|---|
| Application ID | `com.cmosqueda.playpool` | `com.cmosqueda.playpool.capacitor` |
