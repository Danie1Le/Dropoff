/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type ProxyOptions } from 'vite';

/** Forwards /api/<service>/v1/... to that service's /api/v1/... on localhost, as nginx does in Compose (ADR-0009). */
function proxyTo(port: number, name: string): ProxyOptions {
  return {
    target: `http://localhost:${String(port)}`,
    rewrite: (path) => path.replace(`/api/${name}/v1/`, '/api/v1/'),
  };
}

/**
 * `--mode demo` builds the GitHub Pages demo (.env.demo sets VITE_DEMO=1): served under the repository's path, into a
 * folder of its own so it never mixes with the real build.
 */
export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? '/Dropoff/' : '/',
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api/merchant/v1/': proxyTo(8081, 'merchant'),
      '/api/order/v1/': proxyTo(8082, 'order'),
      '/api/dispatch/v1/': proxyTo(8083, 'dispatch'),
      // The Host header is kept (no changeOrigin), so the order service's same-origin check on /ws passes.
      '/ws': { target: 'ws://localhost:8082', ws: true },
    },
  },
  build: {
    outDir: mode === 'demo' ? 'dist-demo' : 'dist',
    // Leaflet, the largest dependency, in a chunk of its own keeps each file under Vite's 500 kB warning and lets
    // browsers keep it cached across app releases.
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: 'leaflet', test: /node_modules[\\/]leaflet[\\/]/ }] } },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    // Times show in the browser's zone; tests read them in UTC, wherever they run.
    env: { TZ: 'UTC' },
    restoreMocks: true,
  },
}));
