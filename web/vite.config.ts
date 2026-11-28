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

export default defineConfig({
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
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    restoreMocks: true,
  },
});
