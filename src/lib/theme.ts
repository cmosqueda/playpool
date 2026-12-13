import { syncSystemBars } from './native';

export type ThemeId = 'opal' | 'grey' | 'light';

export const THEMES: { id: ThemeId; label: string; hint: string; bar: string; swatch: [string, string, string] }[] = [
  { id: 'opal', label: 'Opal Blue', hint: 'The original deep blue', bar: '#050b14', swatch: ['#050b14', '#0e1e34', '#38bdf8'] },
  { id: 'grey', label: 'Dark Grey', hint: 'Neutral graphite', bar: '#121214', swatch: ['#121214', '#232327', '#7dd3fc'] },
  { id: 'light', label: 'Light', hint: 'Bright and clean', bar: '#f2f5f9', swatch: ['#f2f5f9', '#ffffff', '#0284c7'] },
];

export function isThemeId(value: unknown): value is ThemeId {
  return value === 'opal' || value === 'grey' || value === 'light';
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
