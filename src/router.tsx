import { useEffect, useState } from 'react';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  useRouterState,
} from '@tanstack/react-router';
import { FirstUseConsentModal } from '@/components/FirstUseConsentModal';
import { Navbar } from '@/components/Navbar';
import { PlayPoolLogo } from '@/components/PlayPoolLogo';
import { ToastViewport } from '@/components/ToastViewport';
import { hasAcceptedUserConsent } from '@/lib/storage';
import { HomePage } from '@/pages/HomePage';
import { BrowsePage } from '@/pages/BrowsePage';
import { WatchPage } from '@/pages/WatchPage';
import { HlsStudioPage } from '@/pages/HlsStudioPage';
import { LibraryPage } from '@/pages/LibraryPage';
import { SettingsPage } from '@/pages/SettingsPage';

function RootLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [consentAccepted, setConsentAccepted] = useState<boolean>(() => hasAcceptedUserConsent());
  const [reviewTab, setReviewTab] = useState<'overview' | 'privacy' | 'terms' | null>(null);

  useEffect(() => {
    const onOpenConsent = (e: Event) => {
      const detail = (e as CustomEvent<{ tab?: 'overview' | 'privacy' | 'terms' }>).detail;
      setReviewTab(detail?.tab ?? 'privacy');
    };
    window.addEventListener('playpool:open-consent', onOpenConsent);
    return () => window.removeEventListener('playpool:open-consent', onOpenConsent);
  }, []);

  if (!consentAccepted) {
    return (
      <div className="hig-canvas min-h-screen text-[#f5f5f7]">
        <FirstUseConsentModal
          blocking
          onAccepted={() => setConsentAccepted(true)}
        />
      </div>
    );
  }

  return (
    <div className="hig-canvas min-h-screen text-[#f5f5f7]">
      <Navbar />
      <ToastViewport />
      <main className="mx-auto max-w-[1320px] px-4 pt-6 sm:px-6 lg:px-8">
        <div key={pathname} className="hig-page-enter">
          <Outlet />
        </div>
      </main>
      <footer className="mt-16 border-t border-white/[0.08] bg-[#0a0a0c]/70 py-8 text-center text-[12px] text-[#ebebf5]/40 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1320px] flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6 lg:px-8">
          <PlayPoolLogo size="sm" className="opacity-85" />
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span>Local-first storage (IndexedDB) · Zero Personal Data Collected</span>
            <span className="text-white/20">·</span>
            <button
              type="button"
              onClick={() => setReviewTab('privacy')}
              className="text-[#ebebf5]/65 transition hover:text-white hover:underline"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setReviewTab('terms')}
              className="text-[#ebebf5]/65 transition hover:text-white hover:underline"
            >
              Terms &amp; Conditions
            </button>
          </div>
        </div>
      </footer>

      {reviewTab && (
        <FirstUseConsentModal
          blocking={false}
          initialTab={reviewTab}
          onAccepted={() => {
            setConsentAccepted(true);
            setReviewTab(null);
          }}
          onCloseReview={() => setReviewTab(null)}
          onRevoked={() => {
            setReviewTab(null);
            setConsentAccepted(false);
          }}
        />
      )}
    </div>
  );
}

const rootRoute = createRootRoute({
  component: RootLayout,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: HomePage,
});

const browseRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/browse/$category',
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: typeof search.q === 'string' && search.q.trim() ? search.q : undefined,
  }),
  component: BrowsePage,
});

const watchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/watch/$type/$id',
  component: WatchPage,
});

const hlsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/hls',
  validateSearch: (search: Record<string, unknown>): { stream?: string; title?: string } => ({
    stream: typeof search.stream === 'string' ? search.stream : undefined,
    title: typeof search.title === 'string' ? search.title : undefined,
  }),
  component: HlsStudioPage,
});

const libraryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/library',
  component: LibraryPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: SettingsPage,
});

const securityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/security',
  component: SettingsPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  browseRoute,
  watchRoute,
  hlsRoute,
  libraryRoute,
  settingsRoute,
  securityRoute,
]);

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
