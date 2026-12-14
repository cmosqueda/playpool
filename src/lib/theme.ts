import { syncSystemBars } from './native';

export type ThemeId = 'opal' | 'grey' | 'light' | 'pink' | 'hogwarts' | 'onepiece';

export const THEMES: { id: ThemeId; label: string; hint: string; bar: string; swatch: [string, string, string] }[] = [
  { id: 'opal', label: 'Opal Blue', hint: 'The original deep blue', bar: '#050b14', swatch: ['#050b14', '#0e1e34', '#38bdf8'] },
  { id: 'grey', label: 'Dark Grey', hint: 'Neutral graphite', bar: '#121214', swatch: ['#121214', '#232327', '#7dd3fc'] },
  { id: 'light', label: 'Light', hint: 'Bright and clean', bar: '#f2f5f9', swatch: ['#f2f5f9', '#ffffff', '#0284c7'] },
  { id: 'pink', label: 'Soft Pink', hint: 'Honeysuckle and cranberry', bar: '#fdeef3', swatch: ['#fbdce6', '#e8718d', '#a3164a'] },
  { id: 'hogwarts', label: 'Hogwarts', hint: 'Candlelit castle at midnight', bar: '#060c0f', swatch: ['#060c0f', '#14383b', '#d9b45b'] },
  { id: 'onepiece', label: 'One Piece', hint: 'Set sail: ocean, parchment and red', bar: '#bfe4f7', swatch: ['#8fd0f2', '#fbeec6', '#c81e28'] },
];

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((t) => t.id === value);
}

/** Sets the theme on <html> (CSS variables do the rest) and tints the browser UI to match. */
export function applyTheme(theme: ThemeId): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'opal') delete root.dataset.theme;
  else root.dataset.theme = theme;

  const bar = THEMES.find((t) => t.id === theme)?.bar ?? '#050b14';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bar);
  syncSystemBars(theme);
}
