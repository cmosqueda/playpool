import { Capacitor } from '@capacitor/core';

const productionApiOrigin = 'https://playpool-stream.vercel.app';

export function buildApiUrl(
  path: string,
  params?: Record<string, string | number | undefined>,
): string {
  const origin = Capacitor.isNativePlatform()
    ? import.meta.env.VITE_PLAYPOOL_API_ORIGIN?.trim() || productionApiOrigin
    : window.location.origin;
  const url = new URL(path, origin);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  }
  return url.toString();
}
