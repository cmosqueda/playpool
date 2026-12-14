import { useSyncExternalStore } from 'react';
import { Download, Share, Smartphone } from 'lucide-react';
import { getInstallState, promptInstall, subscribeInstall } from '@/lib/pwa';

/** Settings card for installing PlayPool as an app. Hidden inside the Android app and where install isn't possible. */
export function InstallAppCard() {
  const state = useSyncExternalStore(subscribeInstall, getInstallState, () => 'unsupported' as const);
  if (state === 'native-app' || state === 'unsupported') return null;

  return (
    <section className="space-y-2.5">
      <h2 className="px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-(--c-line)/60">App</h2>
      <div className="hig-frosted flex items-center gap-3.5 overflow-hidden rounded-[20px] px-5 py-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-(--c-primary)/18 text-(--c-accent) ring-1 ring-(--c-accent)/25">
          <Smartphone className="h-4.5 w-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-medium text-(--c-text)">Install PlayPool</p>
          <p className="text-[12px] text-(--c-sub)/58">
            {state === 'installed' && 'PlayPool is installed on this device.'}
            {state === 'available' && 'Add PlayPool to your home screen or desktop for a full-screen app with offline browsing.'}
            {state === 'ios-manual' && (
              <>
                Tap <Share className="mx-0.5 inline h-3.5 w-3.5 align-[-2px]" /> Share, then <strong>Add to Home Screen</strong>.
              </>
            )}
          </p>
        </div>
        {state === 'available' && (
          <button
            type="button"
            onClick={() => void promptInstall()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-(--c-primary) px-4 py-2 text-[13px] font-semibold text-(--c-on-primary)"
          >
            <Download className="h-4 w-4" />
            Install
          </button>
        )}
      </div>
    </section>
  );
}
