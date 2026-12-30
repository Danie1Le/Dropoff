/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type HtmlTagDescriptor, type ProxyOptions } from 'vite';

/** Forwards /api/<service>/v1/... to that service's /api/v1/... on localhost, as nginx does in Compose (ADR-0009). */
function proxyTo(port: number, name: string): ProxyOptions {
  return {
    target: `http://localhost:${String(port)}`,
    rewrite: (path) => path.replace(`/api/${name}/v1/`, '/api/v1/'),
  };
}

/** Where GitHub Pages serves the demo build. */
const DEMO_URL = 'https://danie1le.github.io/Dropoff/';

/**
 * What a pasted link to the demo shows. The addresses are absolute, as link previews need them, so only the demo build
 * gets these tags: the normal build does not know its address, and must not send anyone to the demo's. Only a link to
 * the front page gets a preview: Pages answers a deep link (`/Dropoff/orders/1001`) with 404.html and status 404, which
 * link-preview readers generally ignore.
 */
const DEMO_LINK_PREVIEW: HtmlTagDescriptor[] = Object.entries({
  'og:type': 'website',
  'og:url': DEMO_URL,
  'og:title': 'Dropoff: live demo',
  'og:description':
    'Place an order and watch the courier bring it in about 30 seconds. A delivery marketplace, with its services simulated in your browser.',
  'og:image': `${DEMO_URL}link-preview.png`,
  'og:image:width': '1200',
  'og:image:height': '630',
  'og:image:alt': 'Dropoff, beside an order on its way to the customer on a map of Austin.',
  'twitter:card': 'summary_large_image',
}).map(([key, content]) => ({
  tag: 'meta',
  // Open Graph names its tags with `property`, the card with `name`.
  attrs: { [key.startsWith('og:') ? 'property' : 'name']: key, content },
  injectTo: 'head',
}));

/**
 * `--mode demo` builds the GitHub Pages demo (.env.demo sets VITE_DEMO=1): served under the repository's path, into a
 * folder of its own so it never mixes with the real build.
 */
export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? new URL(DEMO_URL).pathname : '/',
  // The link preview's picture, in the demo build only.
  publicDir: mode === 'demo' ? 'public-demo' : false,
  plugins: [
    react(),
    tailwindcss(),
    mode === 'demo' && { name: 'demo-link-preview', transformIndexHtml: () => DEMO_LINK_PREVIEW },
  ],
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
