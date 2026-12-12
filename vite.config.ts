import { defineConfig, loadEnv, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

const config = {
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@shared': path.resolve(__dirname, 'shared'),
    },
  },
  server: {
    port: 5173,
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
