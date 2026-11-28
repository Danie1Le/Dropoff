import { expect, test as base } from '@playwright/test';

/** A tile path: `/{z}/{x}/{y}` with an image or vector extension and an optional `@2x` retina suffix. */
const TILE_PATH = /\/\d+\/\d+\/\d+(?:@\dx)?\.(?:png|jpe?g|webp|pbf|mvt)$/i;

/** Whether a URL addresses a map tile, as a path (`/12/34/56.png`, `/12/34/56@2x.png`, `.pbf`) or as a `z`, `x`, `y` query. */
export function isTileUrl(href: string): boolean {
  const { pathname, searchParams } = new URL(href);
  return TILE_PATH.test(pathname) || ['z', 'x', 'y'].every((name) => searchParams.has(name));
}

/**
 * The end-to-end `test`: nothing outside the app's own origin is fetched (the page's web fonts fall back to the system
 * font), and a test fails if any page requests a map tile from anywhere. Tests need no network beyond the stack and
 * never load tiles (spec #163). The guard sits on the browser context, so every page of the test is covered, whether
 * the test opens it with `context.newPage()` or the app opens it as a popup. A context a test makes itself with
 * `browser.newContext()` is not: build it from the `context` fixture instead.
 */
export const test = base.extend<{ noExternalRequests: undefined }>({
  noExternalRequests: [
    async ({ context, baseURL }, use) => {
      const own = new URL(baseURL ?? '').origin;
      const tiles: string[] = [];
      context.on('request', (request) => {
        if (isTileUrl(request.url())) tiles.push(request.url());
      });
      await context.route(
        (url) => url.protocol.startsWith('http') && url.origin !== own,
        (route) => route.abort(),
      );
      await use(undefined);
      expect(tiles, 'map tiles requested').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
