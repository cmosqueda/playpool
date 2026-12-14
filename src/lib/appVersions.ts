import { buildApiUrl } from './apiUrl';

const repository = 'https://github.com/cmosqueda/playpool';
const apkName = 'PlayPool-Android.apk';
const androidTag = /^android-v(\d+\.\d+\.\d+)$/;
const stableVersion = /^\d+\.\d+\.\d+$/;

export const androidDownloadUrl = `${repository}/releases/latest/download/${apkName}`;
export const currentWebBuild = __PLAYPOOL_WEB_BUILD__;

async function fetchVersionJson(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Version check failed (${response.status})`);
  return response.json();
}

export async function fetchWebVersion(): Promise<typeof currentWebBuild> {
  const build = await fetchVersionJson(buildApiUrl('/version.json')) as Partial<typeof currentWebBuild> | null;
  if (!build || typeof build.version !== 'string' || !stableVersion.test(build.version) ||
      typeof build.builtAt !== 'number' || !Number.isSafeInteger(build.builtAt) || build.builtAt <= 0) {
    throw new Error('Invalid web build information');
  }
  return { version: build.version, builtAt: build.builtAt };
}

export async function fetchAndroidVersion(): Promise<string | null> {
  const release = await fetchVersionJson('https://api.github.com/repos/cmosqueda/playpool/releases/latest') as {
    tag_name?: unknown;
    assets?: Array<{ name?: string; state?: string }>;
  } | null;
  if (!release || typeof release.tag_name !== 'string' || !Array.isArray(release.assets)) {
    throw new Error('Invalid Android release information');
  }
  const version = androidTag.exec(release.tag_name)?.[1];
  const hasApk = release.assets.some((asset) => asset?.name === apkName && asset.state === 'uploaded');
  return version && hasApk ? version : null;
}

export function compareAndroidVersions(left: string, right: string): number {
  const rightParts = right.split('.').map(Number);
  for (const [index, part] of left.split('.').map(Number).entries()) {
    const difference = part - rightParts[index];
    if (difference) return difference;
  }
  return 0;
}
