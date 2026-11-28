import { test as plain } from '@playwright/test';
import { expect, isTileUrl, test } from './fixtures';

const TILE = 'https://tiles.example/12/34/56.png';
const TILES = [
  TILE,
  'https://tiles.example/12/34/56@2x.png?key=k',
  'https://tiles.example/12/34/56.pbf',
  'https://tiles.example/12/34/56.mvt',
  'https://tiles.example/tile?z=12&x=34&y=56',
];
const NOT_TILES = ['http://localhost:8080/', 'http://localhost:8080/api/merchant/v1/merchants?page=0&size=12'];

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

/** Expected to fail: the tile request on the second page must trip the guard at the end of the test. */
test('a tile requested by a page opened with context.newPage() fails the test', async ({ context }) => {
  test.fail();
  const second = await context.newPage();
  await second.goto('/');
  await second.evaluate((url) => fetch(url).then(() => undefined, () => undefined), TILE);
});
