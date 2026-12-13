# Moving your library from the Expo app to the Capacitor app

The two apps store data differently (Expo: SQLite, Capacitor/web: IndexedDB), so data moves through a backup file.
The Expo app already exports the same v2 JSON the web app imports.

1. In the **Expo app**: Library → Backup → Export. Save or share the `.json` file somewhere you can reach from the
   new app (Files, Drive, or send it to yourself).
2. Install the **Capacitor app**. It has a different app ID, so it installs next to the Expo app and nothing is lost.
3. In the Capacitor app: Library → (+) → Import backup, and pick the file.
   - Imports **merge** by ID. Newer watch history and playlist edits on the device are kept; an older file never
     overwrites them. Importing the same file twice changes nothing.
   - Malformed entries are skipped and counted in the result message. Non-HTTPS saved streams are skipped.
4. Check Library (watchlist, playlists, saved episodes, history, saved streams) and Settings (theme, audio, auto-next).
5. Only then uninstall the Expo app.

To back up the Capacitor app: Library → (+) → Export backup opens the Android share sheet, so you can save the file to
Drive or Files. Do this before uninstalling or clearing the app's storage, which erases its data.

## App ID decision (before retiring Expo)

| | Expo | Capacitor |
|---|---|---|
| Application ID | `com.cmosqueda.playpool` | `com.cmosqueda.playpool.capacitor` |

- Keep the current ID: both apps coexist; users migrate through a backup file as above. Safest.
- Change the Capacitor ID to the Expo ID and sign with the same release keystore: the new APK installs *over* the Expo
  app as an update. **The Expo app's SQLite data is not readable by the new app, so a backup export is still required
  first**, and the old data is gone after the update. Do this only after the export step has been verified.
