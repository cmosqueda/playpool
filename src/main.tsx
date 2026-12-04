import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import { router } from './router';
import { installHostPopupGuard } from './lib/adShieldClient';
import { applyMotionPreference, getPreferences } from './lib/storage';
import './index.css';

installHostPopupGuard();
applyMotionPreference(getPreferences().fluidAnimations);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);
