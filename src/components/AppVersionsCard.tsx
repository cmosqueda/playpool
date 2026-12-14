import { useState } from 'react';
import { App } from '@capacitor/app';
import { Download, RefreshCw } from 'lucide-react';
import { isNative } from '@/lib/native';
import {
  androidDownloadUrl,
  compareAndroidVersions,
  currentWebBuild,
  fetchAndroidVersion,
  fetchWebVersion,
} from '@/lib/appVersions';

export function AppVersionsCard() {
  const native = isNative();
  const [checking, setChecking] = useState(false);
  const [webStatus, setWebStatus] = useState<string>();
  const [androidStatus, setAndroidStatus] = useState<string>();

  async function checkVersions() {
    setChecking(true);
    try {
      const [web, android] = await Promise.allSettled([
        fetchWebVersion(),
        Promise.all([fetchAndroidVersion(), native ? App.getInfo() : undefined]),
      ]);

      if (web.status === 'rejected') {
        setWebStatus('Could not check the web version. Try again in a moment.');
      } else if (native) {
        setWebStatus(`Latest web version: ${web.value.version}.`);
      } else if (web.value.builtAt !== currentWebBuild.builtAt) {
        void navigator.serviceWorker?.getRegistration().then((registration) => registration?.update()).catch(() => undefined);
        setWebStatus(`Web update available (${web.value.version}). Close all PlayPool tabs and reopen the app to update.`);
      } else {
        setWebStatus(`Web app is up to date (${web.value.version}).`);
      }

      if (android.status === 'rejected') {
        setAndroidStatus('Could not check the Android version. Try again in a moment.');
      } else {
        const [latest, installed] = android.value;
        if (!latest) {
          setAndroidStatus('No Capacitor APK has been published yet.');
        } else if (!installed) {
          setAndroidStatus(`Latest Android version: ${latest}.`);
        } else if (compareAndroidVersions(latest, installed.version) > 0) {
          setAndroidStatus(`Android update available. Installed: ${installed.version}. Latest: ${latest}. Download it from PlayPool Settings in your browser.`);
        } else {
          setAndroidStatus(`Android app is up to date (${installed.version}).`);
        }
      }
    } finally {
      setChecking(false);
    }
  }

  return (
    <section className="space-y-2.5" aria-labelledby="app-versions-heading">
      <h2 id="app-versions-heading" className="px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-(--c-line)/60">
        Downloads &amp; updates
      </h2>
      <div className="hig-frosted space-y-3 rounded-[20px] px-5 py-4">
        <div className="flex flex-wrap gap-2.5">
          {!native && (
            <a href={androidDownloadUrl} className="hig-press inline-flex items-center gap-1.5 rounded-full bg-(--c-primary) px-4 py-2 text-[13px] font-semibold text-(--c-on-primary)">
              <Download className="h-4 w-4" aria-hidden="true" />
              Download Android APK
            </a>
          )}
          <button
            type="button"
            disabled={checking}
            onClick={() => void checkVersions()}
            className="hig-press inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold text-(--c-text) ring-1 ring-(--c-line)/30 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
            {checking ? 'Checking versions…' : 'Check versions'}
          </button>
        </div>
        <div role="status" aria-atomic="true" className="space-y-1 text-[12px] text-(--c-sub)">
          <p>{webStatus ?? (native ? `Bundled web version: ${currentWebBuild.version}.` : `Web version: ${currentWebBuild.version}.`)}</p>
          {androidStatus && <p>{androidStatus}</p>}
        </div>
      </div>
    </section>
  );
}
