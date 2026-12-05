import { useState } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import { Clapperboard, Home, Layers, Search } from 'lucide-react';
import { useHideOnScrollDown } from '@/lib/hooks';
import { MobileSearchSheet } from './MobileSearchSheet';

export function MobileBottomNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [searchOpen, setSearchOpen] = useState(false);
  const scrolledDown = useHideOnScrollDown();
  const hidden = scrolledDown && !searchOpen;

  const isHome = pathname === '/';
  const isBrowse = pathname.startsWith('/browse');
  const isLibrary = pathname.startsWith('/library');

  return (
    <>
      {/* Subtle bottom vignette matching Apple TV / iOS cinema reference */}
      <div
        aria-hidden="true"
        className={`hig-dock-vignette pointer-events-none fixed inset-x-0 bottom-0 z-40 h-28 bg-gradient-to-t from-[#030811] via-[#050b14]/70 to-transparent md:hidden ${hidden ? 'hig-dock-hidden' : ''}`}
      />

      <nav
        aria-label="Primary Mobile Navigation"
        className={`hig-mobile-dock fixed inset-x-0 bottom-0 z-50 md:hidden ${hidden ? 'hig-dock-hidden' : ''}`}
      >
        <div className="mx-auto grid max-w-md grid-cols-4 items-center px-3 pt-2">
          {/* 1. Home */}
          <Link
            to="/"
            aria-label="Home"
            className="hig-press flex flex-col items-center justify-center gap-1 py-1.5"
          >
            <span
              className={`flex h-9 w-11 items-center justify-center rounded-full transition-colors ${
                isHome ? 'hig-tab-icon-active text-white' : 'text-[#b8d8f4]/55'
              }`}
            >
              <Home className="h-[22px] w-[22px]" strokeWidth={isHome ? 2.25 : 1.75} />
            </span>
            <span
              className={`h-1.5 w-1.5 rounded-full transition-opacity ${
                isHome
                  ? 'hig-tab-dot bg-white opacity-100 shadow-[0_0_8px_rgba(125,211,252,0.9)]'
                  : 'opacity-0'
              }`}
            />
          </Link>

          {/* 2. Explore / Browse */}
          <Link
            to="/browse/$category"
            params={{ category: 'all' }}
            aria-label="Explore"
            className="hig-press flex flex-col items-center justify-center gap-1 py-1.5"
          >
            <span
              className={`flex h-9 w-11 items-center justify-center rounded-full transition-colors ${
                isBrowse ? 'hig-tab-icon-active text-white' : 'text-[#b8d8f4]/55'
              }`}
            >
              <Clapperboard className="h-[22px] w-[22px]" strokeWidth={isBrowse ? 2.25 : 1.75} />
            </span>
            <span
              className={`h-1.5 w-1.5 rounded-full transition-opacity ${
                isBrowse
                  ? 'hig-tab-dot bg-white opacity-100 shadow-[0_0_8px_rgba(125,211,252,0.9)]'
                  : 'opacity-0'
              }`}
            />
          </Link>

          {/* 3. Spotlight Search Sheet */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            className="hig-press flex flex-col items-center justify-center gap-1 py-1.5"
          >
            <span
              className={`flex h-9 w-11 items-center justify-center rounded-full transition-colors ${
                searchOpen ? 'hig-tab-icon-active text-white' : 'text-[#b8d8f4]/55'
              }`}
            >
              <Search className="h-[22px] w-[22px]" strokeWidth={searchOpen ? 2.25 : 1.75} />
            </span>
            <span
              className={`h-1.5 w-1.5 rounded-full transition-opacity ${
                searchOpen
                  ? 'hig-tab-dot bg-white opacity-100 shadow-[0_0_8px_rgba(125,211,252,0.9)]'
                  : 'opacity-0'
              }`}
            />
          </button>

          {/* 4. Library */}
          <Link
            to="/library"
            aria-label="Library"
            className="hig-press flex flex-col items-center justify-center gap-1 py-1.5"
          >
            <span
              className={`flex h-9 w-11 items-center justify-center rounded-full transition-colors ${
                isLibrary ? 'hig-tab-icon-active text-white' : 'text-[#b8d8f4]/55'
              }`}
            >
              <Layers className="h-[22px] w-[22px]" strokeWidth={isLibrary ? 2.25 : 1.75} />
            </span>
            <span
              className={`h-1.5 w-1.5 rounded-full transition-opacity ${
                isLibrary
                  ? 'hig-tab-dot bg-white opacity-100 shadow-[0_0_8px_rgba(125,211,252,0.9)]'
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
