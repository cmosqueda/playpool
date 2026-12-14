import { defineConfig, loadEnv, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';
import { version } from './package.json';

const webBuild = { version, builtAt: Date.now() };
const versionJson = JSON.stringify(webBuild);

const config = {
  plugins: [
    {
      name: 'playpool-version',
      configureServer(server) {
        server.middlewares.use('/version.json', (_request, response) => {
          response.setHeader('Content-Type', 'application/json');
          response.setHeader('Cache-Control', 'no-store');
          response.end(versionJson);
        });
      },
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: versionJson });
      },
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      manifest: false, // public/site.webmanifest is the manifest
      includeAssets: [],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['playpool-shield-extension.zip', 'playpool-shield.user.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/playpool-shield/, /^\/version\.json$/],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          // Callbacks are serialized into the service worker, so they must not reference outside code.
          // Only read-only catalog endpoints are cached; playback, subtitles and the HLS proxy never are.
          // Pull-to-refresh sends cache:'reload'; honour it with a network-first fetch that refreshes the cache.
          {
            urlPattern: ({ url, request }) => request.cache === 'reload' && /^\/api\/(catalog|search\/suggest|media\/)/.test(url.pathname),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'pp-api',
              networkTimeoutSeconds: 8,
              expiration: { maxEntries: 100, maxAgeSeconds: 7 * 86400 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ url }) => /^\/api\/(catalog|search\/suggest|media\/)/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'pp-api',
              expiration: { maxEntries: 100, maxAgeSeconds: 7 * 86400 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'pp-images',
              expiration: { maxEntries: 300, maxAgeSeconds: 30 * 86400, purgeOnQuotaError: true },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  define: { __PLAYPOOL_WEB_BUILD__: versionJson },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@shared': path.resolve(__dirname, 'shared'),
    },
  },
  server: {
    port: 5173,
    // Native projects hold many thousands of build files; watching them stalls the dev server.
    watch: { ignored: ['**/android/**', '**/mobile/**'] },
    headers: {
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy':
        'accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), interest-cohort=()',
    },
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          hls: ['hls.js'],
          vendor: ['react', 'react-dom', '@tanstack/react-router', 'dexie'],
        },
      },
    },
  },
} satisfies UserConfig;

export default defineConfig(({ mode }) => {
  const { VITE_PLAYPOOL_API_ORIGIN } = loadEnv(mode, process.cwd(), 'VITE_PLAYPOOL_API_ORIGIN');
  const override = VITE_PLAYPOOL_API_ORIGIN?.trim();
  if (override) {
    const url = URL.canParse(override) ? new URL(override) : undefined;
    if (!url || url.protocol !== 'https:' || url.pathname !== '/' || url.username || url.password || url.search || url.hash) {
      throw new Error('VITE_PLAYPOOL_API_ORIGIN must be an HTTPS origin without a path or credentials.');
    }
  }
  return config;
});
