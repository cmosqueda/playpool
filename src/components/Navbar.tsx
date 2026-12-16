import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from '@tanstack/react-router';
import {
  ChevronRight,
  Film,
  Menu,
  Radio,
  Settings,
  ShieldCheck,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import { PlayPoolLogo } from './PlayPoolLogo';
import { SearchAutocomplete } from './SearchAutocomplete';

export function Navbar() {
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const navLinks = [
    { label: 'Home', to: '/' as const },
    { label: 'Movies', to: '/browse/$category' as const, params: { category: 'movie' } },
    { label: 'Series', to: '/browse/$category' as const, params: { category: 'tv' } },
    { label: 'Anime', to: '/browse/$category' as const, params: { category: 'anime' } },
    { label: 'HLS', to: '/hls' as const },
    { label: 'Library', to: '/library' as const },
    { label: 'Settings', to: '/settings' as const },
  ];

  const openPolicy = (tab: 'privacy' | 'terms') => {
    setMobileSheetOpen(false);
    window.dispatchEvent(new CustomEvent('playpool:open-consent', { detail: { tab } }));
  };

  return (
    <>
      <header className="hig-frosted-bar sticky top-0 z-50 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] side:hidden">
        {/* Mobile Minimalist Apple TV / iOS Header (Circular Glass Menu · Brand · Circular Glass Settings) */}
        <div className="mx-auto flex h-[56px] items-center justify-between px-4 md:hidden">
          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="hig-pill hig-press inline-flex h-10 w-10 items-center justify-center rounded-full text-(--c-text)"
            aria-label="Open menu"
          >
            <Menu className="h-[19px] w-[19px]" />
          </button>

          <Link to="/" className="hig-press flex items-center">
            <PlayPoolLogo size="sm" />
          </Link>

          <Link
            to="/settings"
            aria-label="Settings"
            className="hig-pill hig-press inline-flex h-10 w-10 items-center justify-center rounded-full text-(--c-text)"
          >
            <Settings className="h-[19px] w-[19px]" />
          </Link>
        </div>

        {/* Desktop & Tablet Header */}
        <div className="mx-auto hidden h-[56px] max-w-[1320px] items-center justify-between gap-4 px-6 md:flex lg:px-8">
          <Link to="/" className="flex items-center transition-opacity hover:opacity-85">
            <PlayPoolLogo size="md" />
          </Link>

          {/* Centered Frosted Segmented Navigation */}
          <nav className="hig-segmented flex items-center gap-0.5 rounded-full p-1">
            {navLinks.map((item) =>
              item.params ? (
                <Link
                  key={item.label}
                  to={item.to}
                  params={item.params}
                  activeProps={{ className: 'hig-segmented-active font-semibold' }}
                  className="hig-press rounded-full px-3 py-1 text-[13px] font-medium text-(--c-sub)/70 transition-colors hover:text-(--c-text) lg:px-3.5"
                >
                  {item.label}
                </Link>
              ) : (
                <Link
                  key={item.label}
                  to={item.to}
                  activeProps={{ className: 'hig-segmented-active font-semibold' }}
                  className="hig-press rounded-full px-3 py-1 text-[13px] font-medium text-(--c-sub)/70 transition-colors hover:text-(--c-text) lg:px-3.5"
                >
                  {item.label}
                </Link>
              )
            )}
          </nav>

          {/* Right: Spotlight Autocomplete Search */}
          <div className="w-52 lg:w-64">
            <SearchAutocomplete
              category="all"
              placeholder="Search titles, plots…"
              enableGlobalShortcut
              inputClassName="h-8"
            />
          </div>
        </div>
      </header>

      {/* Mobile iOS Detent Bottom Sheet Menu */}
      {mobileSheetOpen &&
        createPortal(
          <div
            className="hig-backdrop-enter fixed inset-0 z-[100] flex items-end bg-black/65 backdrop-blur-sm md:hidden"
            onClick={() => setMobileSheetOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="hig-frosted-popover hig-sheet-enter w-full rounded-t-[28px] px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-3"
            >
              {/* iOS Grabber Pill */}
              <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-(--c-white)/25" />

              <div className="mb-4 flex items-center justify-between">
                <PlayPoolLogo size="sm" />
                <button
                  type="button"
                  onClick={() => setMobileSheetOpen(false)}
                  aria-label="Close menu"
                  className="hig-pill flex h-8 w-8 items-center justify-center rounded-full text-(--c-sub)"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2">
                {[
                  {
                    label: 'Movies',
                    sub: 'Trending & top rated films',
                    icon: Film,
                    color: 'text-(--c-accent) bg-(--c-primary)/15',
                    to: '/browse/$category' as const,
                    params: { category: 'movie' },
                  },
                  {
                    label: 'TV Series',
                    sub: 'Seasons & episode tracking',
                    icon: Tv,
                    color: 'text-[#99f6e4] bg-[#2dd4bf]/15',
                    to: '/browse/$category' as const,
                    params: { category: 'tv' },
                  },
                  {
                    label: 'Anime',
                    sub: 'SUB & DUB with AniList sync',
                    icon: Sparkles,
                    color: 'text-(--c-purple) bg-(--c-purple)/15',
                    to: '/browse/$category' as const,
                    params: { category: 'anime' },
                  },
                  {
                    label: 'HLS.js Studio',
                    sub: 'Captured & custom .m3u8 streams',
                    icon: Radio,
                    color: 'text-(--c-green) bg-(--c-green)/15',
                    to: '/hls' as const,
                  },
                  {
                    label: 'Settings & Ad Shield',
                    sub: 'Render quality, storage & sources',
                    icon: ShieldCheck,
                    color: 'text-(--c-orange) bg-(--c-orange)/15',
                    to: '/settings' as const,
                  },
                ].map((entry) => {
                  const Icon = entry.icon;
                  return entry.params ? (
                    <Link
                      key={entry.label}
                      to={entry.to}
                      params={entry.params}
                      onClick={() => setMobileSheetOpen(false)}
                      className="hig-press flex items-center justify-between gap-3 rounded-[16px] bg-(--c-white)/[0.045] px-3.5 py-3 active:bg-(--c-white)/[0.09]"
                    >
                      <div className="flex items-center gap-3">
                        <span className={`flex h-9 w-9 items-center justify-center rounded-[11px] ${entry.color}`}>
                          <Icon className="h-4.5 w-4.5" />
                        </span>
                        <div>
                          <p className="text-[14.5px] font-semibold text-(--c-white)">{entry.label}</p>
                          <p className="text-[12px] text-(--c-sub)/55">{entry.sub}</p>
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-(--c-sub)/40" />
                    </Link>
                  ) : (
                    <Link
                      key={entry.label}
                      to={entry.to}
                      onClick={() => setMobileSheetOpen(false)}
                      className="hig-press flex items-center justify-between gap-3 rounded-[16px] bg-(--c-white)/[0.045] px-3.5 py-3 active:bg-(--c-white)/[0.09]"
                    >
                      <div className="flex items-center gap-3">
                        <span className={`flex h-9 w-9 items-center justify-center rounded-[11px] ${entry.color}`}>
                          <Icon className="h-4.5 w-4.5" />
                        </span>
                        <div>
                          <p className="text-[14.5px] font-semibold text-(--c-white)">{entry.label}</p>
                          <p className="text-[12px] text-(--c-sub)/55">{entry.sub}</p>
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-(--c-sub)/40" />
                    </Link>
                  );
                })}
              </div>

              <div className="mt-4 flex items-center justify-center gap-4 border-t border-(--c-white)/[0.08] pt-3.5 text-[12px] text-(--c-accent-soft)/65">
                <button type="button" onClick={() => openPolicy('privacy')} className="hover:text-(--c-white)">
                  Privacy Policy
                </button>
                <span className="text-(--c-white)/20">·</span>
                <button type="button" onClick={() => openPolicy('terms')} className="hover:text-(--c-white)">
                  Terms &amp; Conditions
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
