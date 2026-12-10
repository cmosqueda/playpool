import Storage from 'expo-sqlite/kv-store';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';

export type ThemeId = 'opal' | 'charcoal' | 'daylight';
export type RenderQuality = 'high' | 'balanced' | 'performance';

export const themeOptions: { id: ThemeId; label: string; hint: string; swatch: [string, string, string] }[] = [
  { id: 'opal', label: 'Opal Blue', hint: 'The original deep blue', swatch: ['#050b14', '#0e1e34', '#38bdf8'] },
  { id: 'charcoal', label: 'Charcoal Black', hint: 'Neutral graphite', swatch: ['#121214', '#232327', '#7dd3fc'] },
  { id: 'daylight', label: 'Day Light', hint: 'Bright and clean', swatch: ['#f2f5f9', '#ffffff', '#0284c7'] },
];

export const qualityOptions: { id: RenderQuality; label: string; hint: string }[] = [
  { id: 'high', label: 'High', hint: 'Springy motion, staggered reveals' },
  { id: 'balanced', label: 'Balanced', hint: 'Short fades, fewer effects' },
  { id: 'performance', label: 'Performance', hint: 'No animations, lightest on battery' },
];

const fixed = {
  deep: '#0284c7', teal: '#99f6e4', green: '#30d158', purple: '#bf5af2', red: '#ff453a', star: '#fbbf24',
  /** Always-white text drawn over artwork with a dark scrim. */
  fixedWhite: '#ffffff', fixedScrim: '#040a12',
} as const;

const palettes = {
  opal: {
    ...fixed, dark: true,
    bg: '#050b14', surface: '#0c1b30', elevated: '#0b1727', frosted: '#0e1e34', frostedStrong: '#122640',
    hairline: 'rgba(148, 216, 255, 0.13)', hairlineStrong: 'rgba(165, 226, 255, 0.22)',
    text: '#f0f7ff', sub: 'rgba(212, 234, 255, 0.68)', tertiary: 'rgba(186, 218, 246, 0.5)',
    accent: '#7dd3fc', blue: '#38bdf8', primary: '#ffffff', onPrimary: '#041320',
    onImage: '#ffffff', onImageSub: 'rgba(212, 234, 255, 0.8)', chrome: 'rgba(5, 11, 20, 0.96)', dock: 'rgba(8, 16, 28, 0.97)',
    overlay: 'rgba(6, 18, 34, 0.78)',
  },
  charcoal: {
    ...fixed, dark: true,
    bg: '#121214', surface: '#212125', elevated: '#1a1a1d', frosted: '#242428', frostedStrong: '#2c2c31',
    hairline: 'rgba(255, 255, 255, 0.1)', hairlineStrong: 'rgba(255, 255, 255, 0.18)',
    text: '#f4f4f6', sub: 'rgba(228, 228, 234, 0.7)', tertiary: 'rgba(200, 200, 210, 0.5)',
    accent: '#7dd3fc', blue: '#38bdf8', primary: '#ffffff', onPrimary: '#0b0b0d',
    onImage: '#ffffff', onImageSub: 'rgba(228, 228, 234, 0.8)', chrome: 'rgba(18, 18, 20, 0.97)', dock: 'rgba(22, 22, 25, 0.98)',
    overlay: 'rgba(18, 18, 20, 0.78)',
  },
  daylight: {
    ...fixed, dark: false,
    bg: '#f2f5f9', surface: '#ffffff', elevated: '#ffffff', frosted: '#ffffff', frostedStrong: '#e8eef6',
    hairline: 'rgba(15, 40, 70, 0.12)', hairlineStrong: 'rgba(15, 40, 70, 0.2)',
    text: '#0b1626', sub: 'rgba(15, 30, 55, 0.72)', tertiary: 'rgba(15, 30, 55, 0.5)',
    accent: '#0284c7', blue: '#0284c7', primary: '#0b1626', onPrimary: '#ffffff',
    onImage: '#0b1626', onImageSub: 'rgba(15, 30, 55, 0.75)', chrome: 'rgba(242, 245, 249, 0.97)', dock: 'rgba(255, 255, 255, 0.98)',
    overlay: 'rgba(255, 255, 255, 0.85)',
  },
} as const;

export type Colors = { [K in keyof typeof palettes.opal]: typeof palettes.opal[K] extends boolean ? boolean : string };
export const radius = { card: 16, wide: 20, pill: 14, sheet: 28 } as const;

/** Motion tuning per rendering quality. */
export type Motion = { enabled: boolean; spring: boolean; duration: number; stagger: number };
const motions: Record<RenderQuality, Motion> = {
  high: { enabled: true, spring: true, duration: 420, stagger: 55 },
  balanced: { enabled: true, spring: false, duration: 240, stagger: 0 },
  performance: { enabled: false, spring: false, duration: 0, stagger: 0 },
};

const THEME_KEY = 'playpool:theme';
const QUALITY_KEY = 'playpool:render-quality';
const isTheme = (v: unknown): v is ThemeId => v === 'opal' || v === 'charcoal' || v === 'daylight';
const isQuality = (v: unknown): v is RenderQuality => v === 'high' || v === 'balanced' || v === 'performance';

type ThemeValue = {
  themeId: ThemeId;
  quality: RenderQuality;
  colors: Colors;
  motion: Motion;
  setTheme: (id: ThemeId) => void;
  setQuality: (quality: RenderQuality) => void;
};

const ThemeContext = createContext<ThemeValue | null>(null);

function readKv<T extends string>(key: string, valid: (v: unknown) => v is T, fallback: T): T {
  try {
    const value = Storage.getItemSync(key);
    return valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themeId, setThemeId] = useState<ThemeId>(() => readKv(THEME_KEY, isTheme, 'opal'));
  const [quality, setQualityState] = useState<RenderQuality>(() => readKv(QUALITY_KEY, isQuality, 'high'));
  const setTheme = useCallback((id: ThemeId) => { setThemeId(id); try { Storage.setItemSync(THEME_KEY, id); } catch { /* keep in memory */ } }, []);
  const setQuality = useCallback((q: RenderQuality) => { setQualityState(q); try { Storage.setItemSync(QUALITY_KEY, q); } catch { /* keep in memory */ } }, []);
  const value = useMemo<ThemeValue>(() => ({
    themeId, quality, colors: palettes[themeId] as Colors, motion: motions[quality], setTheme, setQuality,
  }), [themeId, quality, setTheme, setQuality]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider.');
  return value;
}

export const parseThemeId = (value: unknown): ThemeId | null => {
  if (value === 'grey') return 'charcoal'; // web name
  if (value === 'light') return 'daylight';
  return isTheme(value) ? value : null;
};
export const parseQuality = (value: unknown): RenderQuality | null => (isQuality(value) ? value : null);
export const toWebTheme = (id: ThemeId) => (id === 'charcoal' ? 'grey' : id === 'daylight' ? 'light' : 'opal');

/** Defines styles once per theme; call the returned hook inside a component. */
export function themed<T extends Record<string, ViewStyle | TextStyle | ImageStyle>>(factory: (c: Colors) => T) {
  const cache = new Map<ThemeId, T>();
  return function useThemedStyles(): T {
    const { themeId, colors } = useTheme();
    let styles = cache.get(themeId);
    if (!styles) {
      styles = StyleSheet.create(factory(colors)) as T;
      cache.set(themeId, styles);
    }
    return styles;
  };
}

/** Static Opal palette for error screens that render outside the theme provider. */
export const opalColors = palettes.opal as Colors;
