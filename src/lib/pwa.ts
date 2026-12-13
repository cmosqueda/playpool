import { Capacitor } from '@capacitor/core';
import { toast } from './toast';

/** The browser's deferred install prompt (Chromium only). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallState = 'native-app' | 'installed' | 'available' | 'ios-manual' | 'unsupported';

let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function getInstallState(): InstallState {
  if (Capacitor.isNativePlatform()) return 'native-app';
  if (isStandalone()) return 'installed';
  if (deferred) return 'available';
  if (isIos()) return 'ios-manual';
  return 'unsupported';
}

export function subscribeInstall(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const evt = deferred;
  deferred = null;
  notify();
  await evt.prompt();
  const { outcome } = await evt.userChoice;
  return outcome === 'accepted';
}

/**
 * Registers the service worker and captures the install prompt. Skipped inside the Capacitor app,
 * which already ships its assets in the APK, and in dev so HMR is unaffected.
 */
export function initPwa(): void {
  if (Capacitor.isNativePlatform()) return;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
    toast.success('PlayPool installed');
  });

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  void import('virtual:pwa-register').then(({ registerSW }) => {
    registerSW({
      immediate: true,
      // A new version waits until every tab is closed, so an update never reloads a playing video.
      onNeedRefresh() {
        toast.info('Update ready', 'The new version will load the next time you open PlayPool.', 8000);
      },
      onOfflineReady() {
        toast.success('Ready for offline use', 'The app shell and recently viewed titles are saved on this device.');
      },
    });
  });
}
