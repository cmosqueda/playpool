import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { RouterProvider } from '@tanstack/react-router';
import { router } from './router';
import { installHostPopupGuard } from './lib/adShieldClient';
import { applyMotionPreference, getPreferences } from './lib/storage';
import { installScrollState } from './lib/scrollState';
import { applyTheme } from './lib/theme';
import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/bangers/400.css';
import { initPwa } from './lib/pwa';
import { hideSplash } from './lib/native';
import { handleBackButton } from './lib/backHandlers';
import './index.css';

installHostPopupGuard();
const bootPrefs = getPreferences();
applyMotionPreference(bootPrefs.fluidAnimations, bootPrefs.renderQuality);
applyTheme(bootPrefs.theme);
installScrollState();
initPwa();

if (Capacitor.getPlatform() === 'android') {
  void App.addListener('backButton', () => {
    if (handleBackButton()) return;
    if (router.history.canGoBack()) {
      router.history.back();
    } else {
      void App.minimizeApp();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);

// Let the first frame paint before the native splash fades out.
requestAnimationFrame(() => requestAnimationFrame(hideSplash));
