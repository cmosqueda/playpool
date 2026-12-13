# Android (Capacitor) device checklist

Install `android/app/build/outputs/apk/debug/app-debug.apk` (or the signed release) on a physical phone, then
watch the shield log while testing: `adb logcat -s PlayPoolShield chromium:I`.

## Launch and shell
- [ ] Splash shows the dark background, then fades into the home screen (no white flash).
- [ ] Catalog rows and posters load (needs `https://localhost` in the API's `CORS_ORIGIN`).
- [ ] Content sits below the status bar and above the gesture bar on a notched phone.
- [ ] Android back button: steps back through pages, minimizes on home, closes the player first.
- [ ] Switching to the Light theme turns the status-bar icons dark.

## Ad shield
- [ ] Settings shows the companion shield as **active** (no "install extension" prompt in the player).
- [ ] Tapping around a playing embed never opens the browser or another app (try 3 different sources).
- [ ] logcat shows `Blocked top-level navigation` when an embed tries to redirect, and the app stays put.
- [ ] No full-screen click-trap eats the first taps on the player.

## Playback, per source
Run on one movie, one series episode and one anime with SUB and DUB. For each source (VidLink, VidFast, CineSrc,
2Embed, VidSrc ×3, VidCore, MegaPlay):
- [ ] Plays, with sound; pause/seek work.
- [ ] Fullscreen button hides the system bars; closing the player brings them back.
- [ ] Rotate button locks landscape, then portrait; leaving the player unlocks rotation.
- [ ] Resume: close mid-episode, reopen, playback resumes near the same position.
- [ ] Auto-next advances at the end/outro.
- [ ] Note any source that refuses to load (these likely reject the `https://localhost` origin).

## HLS Studio
- [ ] Apple sample stream plays; subtitles menu works; custom saved URL persists after force-close.

## Library and data
- [ ] Watchlist, playlist, saved episode, history survive force-close and reboot.
- [ ] Backup export/import round-trips (Settings).
