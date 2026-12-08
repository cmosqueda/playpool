import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import { router } from './router';
import { installHostPopupGuard } from './lib/adShieldClient';
import { applyMotionPreference, getPreferences } from './lib/storage';
import { installRipple } from './lib/ripple';
import { installScrollState } from './lib/scrollState';
import { applyTheme } from './lib/theme';
import './index.css';

installHostPopupGuard();
const bootPrefs = getPreferences();
applyMotionPreference(bootPrefs.fluidAnimations, bootPrefs.renderQuality);
applyTheme(bootPrefs.theme);
installRipple();
installScrollState();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);
