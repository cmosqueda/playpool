import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { SplashScreen } from '@capacitor/splash-screen';

/** Implemented in PlayPoolNativePlugin.java. */
const PlayPoolNative = registerPlugin<{ setImmersive(options: { on: boolean }): Promise<void> }>('PlayPoolNative');

/** True inside the Capacitor Android app. Every helper below is a no-op in a normal browser. */
export const isNative = (): boolean => Capacitor.isNativePlatform();

/** Hides the native launch splash once the first screen has rendered. */
export function hideSplash(): void {
  if (!isNative()) return;
  void SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => undefined);
}

/** Matches the status/navigation bar icons to the theme: light icons on dark themes, dark icons on light ones. */
export function syncSystemBars(theme: string): void {
  if (!isNative()) return;
  void SystemBars.setStyle({ style: theme === 'light' || theme === 'pink' || theme === 'onepiece' ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(
    () => undefined
  );
}

/** Immersive mode for the player: hides the status and navigation bars. */
export function setImmersive(on: boolean): void {
  if (!isNative()) return;
  void PlayPoolNative.setImmersive({ on }).catch(() => undefined);
}

/** Real orientation lock. Returns false when the platform can't do it so callers can fall back to CSS rotation. */
export async function lockOrientation(orientation: 'portrait' | 'landscape'): Promise<boolean> {
  if (!isNative()) return false;
  try {
    await ScreenOrientation.lock({ orientation });
    return true;
  } catch {
    return false;
  }
}

export async function unlockOrientation(): Promise<void> {
  if (!isNative()) return;
  try {
    await ScreenOrientation.unlock();
  } catch {
    // nothing to unlock
  }
}
