import { test as plain } from '@playwright/test';
import { BLANK_IMAGE, expect, isTileUrl, test } from './fixtures';

const TILE = 'https://tiles.example/12/34/56.png';
const TILES = [
  TILE,
  'https://tiles.example/12/34/56@2x.png?key=k',
  'https://tiles.example/12/34/56.pbf',
  'https://tiles.example/12/34/56.mvt',
  'https://tiles.example/tile?z=12&x=34&y=56',
];
const NOT_TILES = ['http://localhost:8080/', 'http://localhost:8080/api/merchant/v1/merchants?page=0&size=12'];

// These tests check the guard, not the app: the app's Content-Security-Policy would block their requests to other
// origins before the guard sees them.
test.use({ bypassCSP: true });

plain('isTileUrl recognises tile addresses and nothing else', () => {
  expect(TILES.filter((url) => !isTileUrl(url))).toEqual([]);
  expect(NOT_TILES.filter(isTileUrl)).toEqual([]);
});

/** A second page of the same context: the guard must cover it as it covers the one the `page` fixture opened. */
test('a page opened with context.newPage() cannot reach another origin', async ({ context, baseURL }) => {
  const other = new URL(baseURL ?? '');
  other.hostname = other.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
  const second = await context.newPage();
  await second.goto('/');

  // `no-cors` makes a request that reaches a live server resolve; only the guard's abort makes it reject.
  const reached = await second.evaluate((url) => fetch(url, { mode: 'no-cors' }).then(() => true, () => false), other.origin);

  expect(reached).toBe(false);
});

/** Leaflet sets each tile with `img.src = url`: the page gets the empty image, and no tile is requested. */
test('an image set to a map tile gets an empty image and requests nothing', async ({ page }) => {
  const tiles: string[] = [];
  page.on('request', (request) => {
    if (isTileUrl(request.url())) tiles.push(request.url());
  });
  await page.goto('/');

  const shown = await page.evaluate(async (url) => {
    const tile = new Image();
    tile.src = url;
    await tile.decode().catch(() => undefined);
    return tile.src;
  }, TILE);

  expect(shown).toBe(BLANK_IMAGE);
  expect(tiles).toEqual([]);
});

test('an image that is not a map tile keeps its address, even one that is not a URL', async ({ page }) => {
  await page.goto('/');
  const sources = ['data:image/png;base64,iVBORw0KGgo=', '/favicon.svg', 'https://images.example/logo.png', 'http://'];

  const kept = await page.evaluate(
    (values) =>
      values.map((value) => {
        const image = new Image();
        image.src = value;
        return image.getAttribute('src');
      }),
    sources,
  );

  expect(kept).toEqual(sources);
});

/** Expected to fail: the tile request on the second page must trip the guard at the end of the test. */
test('a tile requested by a page opened with context.newPage() fails the test', async ({ context }) => {
  test.fail();
  const second = await context.newPage();
  await second.goto('/');
  await second.evaluate((url) => fetch(url).then(() => undefined, () => undefined), TILE);
});
