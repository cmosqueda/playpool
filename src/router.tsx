import { useEffect, useState } from 'react';
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  useRouterState,
} from '@tanstack/react-router';
import { FirstUseConsentModal } from '@/components/FirstUseConsentModal';
import { MobileBottomNav } from '@/components/MobileBottomNav';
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
      <div className="hig-canvas min-h-screen text-[#f0f7ff]">
        <FirstUseConsentModal
          blocking
          onAccepted={() => setConsentAccepted(true)}
        />
      </div>
    );
  }

  return (
    <div className="hig-canvas min-h-screen text-[#f0f7ff]">
      <Navbar />
      <ToastViewport />
      <main className="mx-auto max-w-[1320px] px-4 pb-24 pt-4 sm:px-6 md:pb-8 md:pt-6 lg:px-8">
        <div key={pathname} className="hig-page-enter">
          <Outlet />
        </div>
      </main>
      <MobileBottomNav />
      <footer className="mt-16 hidden border-t border-[#94d8ff]/[0.12] bg-[#07111f]/90 py-8 text-center text-[12px] text-[#bddbf5]/55 md:block">
        <div className="mx-auto flex max-w-[1320px] flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6 lg:px-8">
          <PlayPoolLogo size="sm" className="opacity-90" />
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span>Local-first storage (IndexedDB) · Zero Personal Data Collected</span>
            <span className="text-[#94d8ff]/25">·</span>
            <button
              type="button"
              onClick={() => setReviewTab('privacy')}
              className="text-[#bae6fd]/75 transition hover:text-[#7dd3fc] hover:underline"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setReviewTab('terms')}
              className="text-[#bae6fd]/75 transition hover:text-[#7dd3fc] hover:underline"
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

export interface BrowseSearchParams {
  q?: string;
  page?: number;
  genre?: string;
  sort?: string;
  year?: string;
}

const browseRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/browse/$category',
  validateSearch: (search: Record<string, unknown>): BrowseSearchParams => {
    const rawPage = Number(search.page);
    const page =
      Number.isInteger(rawPage) && rawPage > 1 && rawPage <= 50 ? rawPage : undefined;
    const genre =
      typeof search.genre === 'string' && search.genre.trim() && search.genre !== 'all'
        ? search.genre.trim()
        : undefined;
    const sort =
      typeof search.sort === 'string' &&
      ['trending', 'popular', 'top_rated', 'recent'].includes(search.sort) &&
      search.sort !== 'trending'
        ? search.sort
        : undefined;
    const year =
      typeof search.year === 'string' && search.year.trim() && search.year !== 'all'
        ? search.year.trim()
        : undefined;
    const q = typeof search.q === 'string' && search.q.trim() ? search.q.trim() : undefined;

    return { q, page, genre, sort, year };
  },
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
  defaultViewTransition: true,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
