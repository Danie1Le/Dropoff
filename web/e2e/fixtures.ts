import { expect, test as base } from '@playwright/test';

/**
 * Whether a URL addresses a map tile, as a path (`/12/34/56.png`, `/12/34/56@2x.png`, `.pbf`) or as a `z`, `x`, `y`
 * query. Self-contained, since each page runs its source too (`blankTileImages`).
 */
export function isTileUrl(href: string): boolean {
  const { pathname, searchParams } = new URL(href);
  // A tile path: `/{z}/{x}/{y}` with an image or vector extension and an optional `@2x` retina suffix.
  return (
    /\/\d+\/\d+\/\d+(?:@\dx)?\.(?:png|jpe?g|webp|pbf|mvt)$/i.test(pathname) ||
    ['z', 'x', 'y'].every((name) => searchParams.has(name))
  );
}

/** The empty image a map tile is swapped for. */
export const BLANK_IMAGE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/**
 * Runs in each page before its own scripts: an image whose `src` is set to a map tile, as Leaflet sets each tile, gets
 * an empty image instead, so screens with a map are tested without requesting tiles. Every other value, one that is not
 * a URL included, goes to the browser unchanged.
 */
function blankTileImages(isTile: (href: string) => boolean, blank: string) {
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    ...src,
    set(this: HTMLImageElement, value: unknown) {
      let tile = false;
      try {
        tile = isTile(new URL(String(value), document.baseURI).href);
      } catch {
        // Not a URL: the browser decides what such a value means.
      }
      src?.set?.call(this, tile ? blank : value);
    },
  });
}

/**
 * The end-to-end `test`: nothing outside the app's own origin is fetched (the app uses system fonts, so a font request
 * from anywhere else would fail too), an image set to a map tile is swapped for an empty one before it is requested, and a test fails if any page
 * still requests a map tile from anywhere (by `fetch`, an `src` attribute, CSS). Tests need no network beyond the stack
 * and never load tiles (spec #163). The guard sits on the browser context, so every page of the test is covered,
 * whether the test opens it with `context.newPage()` or the app opens it as a popup. A context a test makes itself with
 * `browser.newContext()` is not: build it from the `context` fixture instead.
 */
export const test = base.extend<{ noExternalRequests: undefined; noPolicyViolations: undefined }>({
  /** A test fails if the browser refused anything under nginx's Content-Security-Policy: the policy must fit the app. */
  noPolicyViolations: [
    async ({ context }, use) => {
      const refused: string[] = [];
      context.on('console', (message) => {
        if (/Content Security Policy/i.test(message.text())) refused.push(message.text());
      });
      await use(undefined);
      expect(refused, 'Content-Security-Policy violations').toEqual([]);
    },
    { auto: true },
  ],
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
      await context.addInitScript({
        content: `(${blankTileImages.toString()})(${isTileUrl.toString()}, ${JSON.stringify(BLANK_IMAGE)});`,
      });
      await use(undefined);
      expect(tiles, 'map tiles requested').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
