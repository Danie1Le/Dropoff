import { expect, test as base } from '@playwright/test';

/** A map tile address (`/{z}/{x}/{y}.png`), whichever host the tile URL points at. */
const TILE_PATH = /\/\d+\/\d+\/\d+\.(?:png|jpe?g|webp)(?:\?|$)/;

/**
 * The end-to-end `test`: nothing outside the app's own origin is fetched (the page's web fonts fall back to the system
 * font), and a test fails if the page requests a map tile from anywhere. Tests need no network beyond the stack and
 * never load tiles (spec #163).
 */
export const test = base.extend<{ noExternalRequests: undefined }>({
  noExternalRequests: [
    async ({ page, baseURL }, use) => {
      const own = new URL(baseURL ?? '').origin;
      const tiles: string[] = [];
      page.on('request', (request) => {
        if (TILE_PATH.test(request.url())) tiles.push(request.url());
      });
      await page.route(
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
