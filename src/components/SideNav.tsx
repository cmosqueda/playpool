import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import {
  Film,
  Home,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Search,
  Settings,
  Sparkles,
  Tv,
  type LucideIcon,
} from 'lucide-react';
import { PlayPoolLogo, PlayPoolMark } from './PlayPoolLogo';
import { SearchAutocomplete } from './SearchAutocomplete';

interface SideNavProps {
  collapsed: boolean;
  onToggle: () => void;
}

type NavEntry = {
  key: string;
  label: string;
  icon: LucideIcon;
  to: '/' | '/browse/$category' | '/hls' | '/library' | '/settings';
  params?: { category: string };
  match: (pathname: string) => boolean;
};

const DISCOVER: NavEntry[] = [
  { key: 'home', label: 'Home', icon: Home, to: '/', match: (p) => p === '/' },
  {
    key: 'movie',
    label: 'Movies',
    icon: Film,
    to: '/browse/$category',
    params: { category: 'movie' },
    match: (p) => p.startsWith('/browse/movie') || p.startsWith('/watch/movie'),
  },
  {
    key: 'tv',
    label: 'Series',
    icon: Tv,
    to: '/browse/$category',
    params: { category: 'tv' },
    match: (p) => p.startsWith('/browse/tv') || p.startsWith('/watch/tv'),
  },
  {
    key: 'anime',
    label: 'Anime',
    icon: Sparkles,
    to: '/browse/$category',
    params: { category: 'anime' },
    match: (p) => p.startsWith('/browse/anime') || p.startsWith('/watch/anime'),
  },
];

const YOU: NavEntry[] = [
  { key: 'library', label: 'Library', icon: Layers, to: '/library', match: (p) => p.startsWith('/library') },
  { key: 'hls', label: 'HLS Studio', icon: Radio, to: '/hls', match: (p) => p.startsWith('/hls') },
  {
    key: 'settings',
    label: 'Settings',
    icon: Settings,
    to: '/settings',
    match: (p) => p.startsWith('/settings') || p.startsWith('/security'),
  },
];

const ALL = [...DISCOVER, ...YOU];

export function SideNav({ collapsed, onToggle }: SideNavProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const activeKey = ALL.find((e) => e.match(pathname))?.key ?? null;

  const listRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef(new Map<string, HTMLAnchorElement>());
  const [indicator, setIndicator] = useState<{ top: number; height: number } | null>(null);
  const [searchFocusNonce, setSearchFocusNonce] = useState(0);

  useLayoutEffect(() => {
    const measure = () => {
      const el = activeKey ? itemRefs.current.get(activeKey) : null;
      setIndicator(el ? { top: el.offsetTop, height: el.offsetHeight } : null);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [activeKey]);

  const openPolicy = (tab: 'privacy' | 'terms') => {
    window.dispatchEvent(new CustomEvent('playpool:open-consent', { detail: { tab } }));
  };

  const renderItem = (entry: NavEntry) => {
    const Icon = entry.icon;
    const active = entry.key === activeKey;
    const common = {
      ref: (node: HTMLAnchorElement | null) => {
        if (node) itemRefs.current.set(entry.key, node);
        else itemRefs.current.delete(entry.key);
      },
      'aria-current': active ? ('page' as const) : undefined,
      'aria-label': entry.label,
      className: `group hig-press relative z-10 flex h-11 items-center gap-3.5 rounded-[14px] px-[19px] text-[14.5px] outline-none transition-colors duration-200 ${
        active ? 'font-semibold text-(--c-white)' : 'font-medium text-(--c-sub)/70 hover:bg-(--c-white)/[0.06] hover:text-(--c-white)'
      }`,
    };
    const inner = (
      <>
        <Icon
          className={`h-[21px] w-[21px] shrink-0 transition-transform duration-300 ease-[var(--hig-spring)] ${
            active ? 'scale-110 text-(--c-accent)' : 'group-hover:scale-105'
          }`}
          strokeWidth={active ? 2.2 : 1.8}
        />
        <span className="hig-side-label whitespace-nowrap">{entry.label}</span>
        {collapsed && (
          <span className="hig-media hig-side-tip pointer-events-none absolute left-[calc(100%+10px)] top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-[10px] bg-[#0a1626]/95 px-2.5 py-1.5 text-[12.5px] font-semibold text-(--c-white) shadow-lg ring-1 ring-(--c-white)/10">
            {entry.label}
          </span>
        )}
      </>
    );
    return entry.params ? (
      <Link key={entry.key} to={entry.to} params={entry.params} {...common}>
        {inner}
      </Link>
    ) : (
      <Link key={entry.key} to={entry.to as '/'} {...common}>
        {inner}
      </Link>
    );
  };

  return (
    <aside
      aria-label="Primary navigation"
      className={`hig-sidebar fixed inset-y-0 left-0 z-50 hidden flex-col px-3.5 pb-4 pt-5 side:flex ${
        collapsed ? 'hig-side-collapsed' : ''
      }`}
    >
      <div
        className={`flex pl-[13px] pr-1 ${
          collapsed ? 'flex-col items-start gap-3' : 'h-10 items-center justify-between'
        }`}
      >
        <Link to="/" aria-label="PlayPool home" className="hig-press flex shrink-0 items-center">
          {collapsed ? <PlayPoolMark size={30} /> : <PlayPoolLogo size="md" />}
        </Link>
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hig-press -ml-[3px] flex h-9 w-9 items-center justify-center rounded-full text-(--c-sub)/60 transition-colors hover:bg-(--c-white)/[0.08] hover:text-(--c-white)"
        >
          {collapsed ? <PanelLeftOpen className="h-[19px] w-[19px]" /> : <PanelLeftClose className="h-[19px] w-[19px]" />}
        </button>
      </div>

      <div className="mt-5 h-10">
        {collapsed ? (
          <button
            type="button"
            onClick={() => {
              onToggle();
              setSearchFocusNonce((n) => n + 1);
            }}
            aria-label="Search"
            className="hig-press flex h-10 w-full items-center rounded-[14px] px-[19px] text-(--c-sub)/70 transition-colors hover:bg-(--c-white)/[0.06] hover:text-(--c-white)"
          >
            <Search className="h-[21px] w-[21px]" strokeWidth={1.8} />
          </button>
        ) : (
          <SearchAutocomplete
            key={searchFocusNonce}
            category="all"
            placeholder="Search"
            enableGlobalShortcut
            popoverAlign="left"
            autoFocus={searchFocusNonce > 0}
            inputClassName="h-10 !rounded-[14px]"
          />
        )}
      </div>

      <nav
        className={`mt-4 min-h-0 flex-1 hide-scrollbar ${
          collapsed ? 'overflow-visible' : 'overflow-y-auto overflow-x-hidden'
        }`}
      >
        <div ref={listRef} className="relative flex flex-col gap-1">
          <div
            aria-hidden="true"
            className="hig-side-indicator absolute inset-x-0 top-0 rounded-[14px]"
            style={{
              height: indicator?.height ?? 44,
              opacity: indicator ? 1 : 0,
              transform: `translate3d(0, ${indicator?.top ?? 0}px, 0)`,
            }}
          />
          {DISCOVER.map(renderItem)}
          <p
            className={`hig-side-label px-[19px] pb-1 pt-5 text-[11px] font-semibold uppercase tracking-[0.1em] text-(--c-accent-soft)/40 ${
              collapsed ? 'h-3 !pt-0 !pb-0' : ''
            }`}
          >
            {collapsed ? '' : 'You'}
          </p>
          {YOU.map(renderItem)}
        </div>
      </nav>

      {!collapsed && (
        <div className="mt-3 border-t border-(--c-white)/[0.08] pt-3">
          <div className="hig-side-label flex items-center gap-3 px-[19px] text-[11.5px] text-(--c-accent-soft)/50">
            <button type="button" onClick={() => openPolicy('privacy')} className="hover:text-(--c-white)">
              Privacy
            </button>
            <span className="text-(--c-white)/20">·</span>
            <button type="button" onClick={() => openPolicy('terms')} className="hover:text-(--c-white)">
              Terms
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
