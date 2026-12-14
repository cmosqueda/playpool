import { useEffect, useState } from 'react';
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  useRouterState,
} from '@tanstack/react-router';
import { PageLoader } from '@/components/BrandLoader';
import { PullToRefresh } from '@/components/PullToRefresh';
import { triggerRefresh } from '@/lib/refresh';
import { FirstUseConsentModal } from '@/components/FirstUseConsentModal';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { Navbar } from '@/components/Navbar';
import { SideNav } from '@/components/SideNav';
import { PlayPoolLogo } from '@/components/PlayPoolLogo';
import { ToastViewport } from '@/components/ToastViewport';
import { hasAcceptedUserConsent } from '@/lib/storage';
import { HomePage } from '@/pages/HomePage';

const SIDEBAR_KEY = 'playpool:sidebar-collapsed:v1';

function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === '1';
  } catch {
    return false;
  }
}

const BrowsePage = lazyRouteComponent(() => import('@/pages/BrowsePage'), 'BrowsePage');
const WatchPage = lazyRouteComponent(() => import('@/pages/WatchPage'), 'WatchPage');
const HlsStudioPage = lazyRouteComponent(() => import('@/pages/HlsStudioPage'), 'HlsStudioPage');
const LibraryPage = lazyRouteComponent(() => import('@/pages/LibraryPage'), 'LibraryPage');
const SettingsPage = lazyRouteComponent(() => import('@/pages/SettingsPage'), 'SettingsPage');

function RootLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [consentAccepted, setConsentAccepted] = useState<boolean>(() => hasAcceptedUserConsent());
  const [reviewTab, setReviewTab] = useState<'overview' | 'privacy' | 'terms' | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readSidebarCollapsed);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0');
      } catch {
        // storage unavailable
      }
      return next;
    });
  };

  // Remounting the page re-runs its data loading; the URL, filters and history stay exactly as they were.
  const handleRefresh = () => {
    triggerRefresh();
    setRefreshNonce((n) => n + 1);
  };

  // The landing hero is edge to edge; every other page sits in a centred column.
  const fullBleed = pathname === '/';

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
      <div className="hig-canvas min-h-screen text-(--c-text)">
        <FirstUseConsentModal
          blocking
          onAccepted={() => setConsentAccepted(true)}
        />
      </div>
    );
  }

  return (
    <div
      data-side={sidebarCollapsed ? 'collapsed' : 'expanded'}
      className="hig-shell hig-canvas min-h-screen text-(--c-text)"
    >
      <SideNav collapsed={sidebarCollapsed} onToggle={toggleSidebar} />
      <PullToRefresh onRefresh={handleRefresh} />
      <div className="hig-side-offset">
      <Navbar />
      <ToastViewport />
      <main
        className={
          fullBleed
            ? 'pb-20 md:pb-8'
            : 'mx-auto max-w-[1320px] px-4 pb-20 pt-4 sm:px-6 md:pb-8 md:pt-6 lg:px-8'
        }
      >
        <div key={`${pathname}:${refreshNonce}`} className="hig-page-enter">
          <Outlet />
        </div>
      </main>
      <MobileBottomNav />
      <footer className="mt-16 hidden border-t border-(--c-line)/[0.12] bg-(--c-bg)/90 py-8 text-center text-[12px] text-(--c-sub)/55 md:block">
        <div className="mx-auto flex max-w-[1320px] flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-6 lg:px-8">
          <PlayPoolLogo size="sm" className="opacity-90" />
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span>Local-first storage (IndexedDB) · Zero Personal Data Collected</span>
            <span className="text-(--c-line)/25">·</span>
            <button
              type="button"
              onClick={() => setReviewTab('privacy')}
              className="text-(--c-accent-soft)/75 transition hover:text-(--c-accent) hover:underline"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setReviewTab('terms')}
              className="text-(--c-accent-soft)/75 transition hover:text-(--c-accent) hover:underline"
            >
              Terms &amp; Conditions
            </button>
          </div>
        </div>
      </footer>
      </div>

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
  validateSearch: (search: Record<string, unknown>): { season?: number; episode?: number; play?: 1 } => {
    const season = typeof search.season === 'number' || typeof search.season === 'string' ? Number(search.season) : NaN;
    const episode = typeof search.episode === 'number' || typeof search.episode === 'string' ? Number(search.episode) : NaN;
    return {
      season: Number.isInteger(season) && season >= 1 && season <= 100 ? season : undefined,
      episode: Number.isInteger(episode) && episode >= 1 && episode <= 5000 ? episode : undefined,
      // Set by "Watch Now": open the player as soon as the title has loaded.
      play: Number(search.play) === 1 ? 1 : undefined,
    };
  },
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
  scrollRestoration: true,
  defaultPendingComponent: PageLoader,
  defaultPendingMs: 160,
  defaultPendingMinMs: 380,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
