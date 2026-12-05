import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Menu, X } from 'lucide-react';
import { PlayPoolLogo } from './PlayPoolLogo';
import { SearchAutocomplete } from './SearchAutocomplete';

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { label: 'Home', to: '/' as const },
    { label: 'Movies', to: '/browse/$category' as const, params: { category: 'movie' } },
    { label: 'Series', to: '/browse/$category' as const, params: { category: 'tv' } },
    { label: 'Anime', to: '/browse/$category' as const, params: { category: 'anime' } },
    { label: 'HLS', to: '/hls' as const },
    { label: 'Library', to: '/library' as const },
    { label: 'Settings', to: '/settings' as const },
  ];

  return (
    <header className="hig-frosted-bar sticky top-0 z-50">
      <div className="mx-auto flex h-[56px] max-w-[1320px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* PlayPool Logotype */}
        <Link to="/" className="flex items-center transition-opacity hover:opacity-85">
          <PlayPoolLogo size="md" />
        </Link>

        {/* Centered Frosted Segmented Navigation */}
        <nav className="hig-segmented hidden items-center gap-0.5 rounded-full p-1 lg:flex">
          {navLinks.map((item) =>
            item.params ? (
              <Link
                key={item.label}
                to={item.to}
                params={item.params}
                activeProps={{ className: 'hig-segmented-active font-semibold' }}
                className="rounded-full px-3.5 py-1 text-[13px] font-medium text-[#cbe5fc]/70 transition-colors hover:text-[#f0f7ff]"
              >
                {item.label}
              </Link>
            ) : (
              <Link
                key={item.label}
                to={item.to}
                activeProps={{ className: 'hig-segmented-active font-semibold' }}
                className="rounded-full px-3.5 py-1 text-[13px] font-medium text-[#cbe5fc]/70 transition-colors hover:text-[#f0f7ff]"
              >
                {item.label}
              </Link>
            )
          )}
        </nav>

        {/* Right: Spotlight Autocomplete Search */}
        <div className="flex items-center gap-2">
          <div className="hidden w-52 sm:block md:w-64">
            <SearchAutocomplete
              category="all"
              placeholder="Search titles, plots…"
              enableGlobalShortcut
              inputClassName="h-8"
            />
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            className="hig-pill inline-flex h-8 w-8 items-center justify-center rounded-full text-[#f0f7ff] lg:hidden"
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#94d8ff]/[0.14] bg-[#081526]/98 px-4 py-4 lg:hidden">
          <div className="mb-3">
            <SearchAutocomplete
              category="all"
              placeholder="Search movies, series, anime…"
              inputClassName="h-10 rounded-[12px]"
              onNavigateComplete={() => setMobileOpen(false)}
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {navLinks.map((item) =>
              item.params ? (
                <Link
                  key={item.label}
                  to={item.to}
                  params={item.params}
                  onClick={() => setMobileOpen(false)}
                  activeProps={{ className: 'bg-[#38bdf8]/20 text-[#7dd3fc] ring-1 ring-[#7dd3fc]/30' }}
                  className="rounded-[12px] bg-[#7dd3fc]/[0.07] px-3.5 py-2.5 text-[14px] font-medium text-[#f0f7ff]"
                >
                  {item.label}
                </Link>
              ) : (
                <Link
                  key={item.label}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  activeProps={{ className: 'bg-[#38bdf8]/20 text-[#7dd3fc] ring-1 ring-[#7dd3fc]/30' }}
                  className="rounded-[12px] bg-[#7dd3fc]/[0.07] px-3.5 py-2.5 text-[14px] font-medium text-[#f0f7ff]"
                >
                  {item.label}
                </Link>
              )
            )}
          </div>
        </div>
      )}
    </header>
  );
}
