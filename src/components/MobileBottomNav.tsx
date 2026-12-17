import { useEffect, useState } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import { Clapperboard, Home, Layers, Search } from 'lucide-react';
import { SIDE_LAYOUT_QUERY, useHideOnScrollDown, useMediaQuery } from '@/lib/hooks';
import { MobileSearchSheet } from './MobileSearchSheet';

export function MobileBottomNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [searchOpen, setSearchOpen] = useState(false);
  const scrolledDown = useHideOnScrollDown();
  const hidden = scrolledDown && !searchOpen;

  // The sidebar layout has its own search box, so close the sheet there to release the page scroll lock.
  const sideLayout = useMediaQuery(SIDE_LAYOUT_QUERY);
  useEffect(() => {
    if (sideLayout) setSearchOpen(false);
  }, [sideLayout]);

  const isHome = pathname === '/';
  const isBrowse = pathname.startsWith('/browse');
  const isLibrary = pathname.startsWith('/library');

  return (
    <>
      {/* Subtle bottom vignette matching Apple TV / iOS cinema reference */}
      <div
        aria-hidden="true"
        className={`hig-dock-vignette pointer-events-none fixed inset-x-0 bottom-0 z-40 h-20 bg-gradient-to-t from-(--c-bg) via-(--c-bg)/70 to-transparent md:hidden ${hidden ? 'hig-dock-hidden' : ''}`}
      />

      <nav
        aria-label="Primary Mobile Navigation"
        className={`hig-mobile-dock fixed inset-x-0 bottom-0 z-50 md:hidden ${hidden ? 'hig-dock-hidden' : ''}`}
      >
        <div className="mx-auto grid max-w-md grid-cols-4 items-center px-3 pt-1">
          {/* 1. Home */}
          <Link
            to="/"
            aria-label="Home"
            className="hig-press flex flex-col items-center justify-center gap-0.5 py-1"
          >
            <span
              className={`flex h-8 w-10 items-center justify-center rounded-full transition-colors ${
                isHome ? 'hig-tab-icon-active text-(--c-white)' : 'text-(--c-sub)/55'
              }`}
            >
              <Home className="h-5 w-5" strokeWidth={isHome ? 2.25 : 1.75} />
            </span>
            <span
              className={`h-1 w-1 rounded-full transition-opacity ${
                isHome
                  ? 'hig-tab-dot bg-white opacity-100 shadow-[0_0_8px_var(--c-accent)]'
                  : 'opacity-0'
              }`}
            />
          </Link>

          {/* 2. Explore / Browse */}
          <Link
            to="/browse/$category"
            params={{ category: 'all' }}
            aria-label="Explore"
            className="hig-press flex flex-col items-center justify-center gap-0.5 py-1"
          >
            <span
              className={`flex h-8 w-10 items-center justify-center rounded-full transition-colors ${
                isBrowse ? 'hig-tab-icon-active text-(--c-white)' : 'text-(--c-sub)/55'
              }`}
            >
              <Clapperboard className="h-5 w-5" strokeWidth={isBrowse ? 2.25 : 1.75} />
            </span>
            <span
              className={`h-1 w-1 rounded-full transition-opacity ${
                isBrowse
                  ? 'hig-tab-dot bg-white opacity-100 shadow-[0_0_8px_var(--c-accent)]'
                  : 'opacity-0'
              }`}
            />
          </Link>

          {/* 3. Spotlight Search Sheet */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            className="hig-press flex flex-col items-center justify-center gap-0.5 py-1"
          >
            <span
              className={`flex h-8 w-10 items-center justify-center rounded-full transition-colors ${
                searchOpen ? 'hig-tab-icon-active text-(--c-white)' : 'text-(--c-sub)/55'
              }`}
            >
              <Search className="h-5 w-5" strokeWidth={searchOpen ? 2.25 : 1.75} />
            </span>
            <span
              className={`h-1 w-1 rounded-full transition-opacity ${
                searchOpen
                  ? 'hig-tab-dot bg-white opacity-100 shadow-[0_0_8px_var(--c-accent)]'
                  : 'opacity-0'
              }`}
            />
          </button>

          {/* 4. Library */}
          <Link
            to="/library"
            aria-label="Library"
            className="hig-press flex flex-col items-center justify-center gap-0.5 py-1"
          >
            <span
              className={`flex h-8 w-10 items-center justify-center rounded-full transition-colors ${
                isLibrary ? 'hig-tab-icon-active text-(--c-white)' : 'text-(--c-sub)/55'
              }`}
            >
              <Layers className="h-5 w-5" strokeWidth={isLibrary ? 2.25 : 1.75} />
            </span>
            <span
              className={`h-1 w-1 rounded-full transition-opacity ${
                isLibrary
                  ? 'hig-tab-dot bg-white opacity-100 shadow-[0_0_8px_var(--c-accent)]'
                  : 'opacity-0'
              }`}
            />
          </Link>
        </div>
      </nav>

      <MobileSearchSheet open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
