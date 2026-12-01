import type { MenuItem, Merchant } from '../api/clients';
import { DEMO_AREA_CENTER, DEMO_AREA_RADIUS_METERS } from '../map/demoAreaNumbers';

/**
 * The demo world, made the way the simulator's Seeder makes it (tools/simulator): the same 10 merchants within 4 km of
 * downtown Austin, 8 menu items each priced $4.99 to $19.99, and 30 couriers spread over the 8 km demo area. The same
 * seed always makes the same world; the places differ from the simulator's, whose random numbers come from Java.
 */

/** A point in degrees. */
export interface Point {
  lat: number;
  lng: number;
}

/** A courier waiting somewhere in the city for a delivery. */
export interface DemoCourier {
  id: number;
  home: Point;
}

/** Everything the demo starts with. */
export interface World {
  merchants: Merchant[];
  menus: Map<number, MenuItem[]>;
  couriers: DemoCourier[];
}

/** Downtown Austin, the centre of the demo area (the simulator's Austin). */
export const DOWNTOWN: Point = { ...DEMO_AREA_CENTER };

const CITY_RADIUS_METERS = DEMO_AREA_RADIUS_METERS;
const MERCHANT_RADIUS_METERS = 4_000;
const METERS_PER_DEGREE_LAT = 111_320;

const MERCHANT_NAMES = [
  'Congress Tacos',
  'South Lamar BBQ',
  'Barton Springs Burgers',
  'East Sixth Noodles',
  'Rainey Street Pizza',
  'Zilker Salads',
  'Mueller Curry House',
  'Hyde Park Bagels',
  'Clarksville Sushi',
  'Riverside Pho',
];
const DISHES = [
  'Breakfast taco',
  'Brisket plate',
  'Cheeseburger',
  'Spicy noodles',
  'Margherita pizza',
  'Kale salad',
  'Chicken curry',
  'Everything bagel',
  'Salmon roll',
  'Beef pho',
  'Queso and chips',
  'Iced tea',
];
const STREETS = ['Congress Ave', 'Lamar Blvd', 'Guadalupe St', 'Burnet Rd', 'Riverside Dr', 'Cesar Chavez St', 'Airport Blvd'];
const ITEMS_PER_MERCHANT = 8;
const COURIERS = 30;

/** A seeded random number generator (mulberry32): numbers in [0, 1), the same sequence for the same seed. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** A uniformly random point within `radiusMeters` of downtown, as the simulator's Austin.randomPoint picks one. */
function randomPoint(random: () => number, radiusMeters: number): Point {
  // sqrt keeps the density even across the disc instead of bunching points near the centre.
  const radius = radiusMeters * Math.sqrt(random());
  const angle = 2 * Math.PI * random();
  const dLat = (radius * Math.cos(angle)) / METERS_PER_DEGREE_LAT;
  const dLng = (radius * Math.sin(angle)) / (METERS_PER_DEGREE_LAT * Math.cos((DOWNTOWN.lat * Math.PI) / 180));
  return { lat: DOWNTOWN.lat + dLat, lng: DOWNTOWN.lng + dLng };
}

/** The entry at `index` of a list that is never empty. */
function entryAt<T>(list: readonly T[], index: number): T {
  const entry = list[index % list.length];
  if (entry === undefined) throw new Error('Empty list');
  return entry;
}

function address(random: () => number): string {
  const number = 100 + Math.floor(random() * 9_900);
  return `${String(number)} ${entryAt(STREETS, Math.floor(random() * STREETS.length))}, Austin, TX`;
}

/** Makes the demo world from `seed`. */
export function makeWorld(seed: number): World {
  const random = seededRandom(seed);
  const merchants: Merchant[] = [];
  const menus = new Map<number, MenuItem[]>();
  MERCHANT_NAMES.forEach((name, i) => {
    const id = i + 1;
    const at = randomPoint(random, MERCHANT_RADIUS_METERS);
    merchants.push({ id, name, address: address(random), lat: at.lat, lng: at.lng, open: true });
    const items: MenuItem[] = [];
    for (let j = 0; j < ITEMS_PER_MERCHANT; j++) {
      // Whole dollars minus one cent, from $4.99 to $19.99.
      const priceCents = (5 + Math.floor(random() * 16)) * 100 - 1;
      items.push({ id: id * 100 + j + 1, merchantId: id, name: entryAt(DISHES, i + j), priceCents, available: true });
    }
    menus.set(id, items);
  });
  const couriers: DemoCourier[] = [];
  for (let id = 1; id <= COURIERS; id++) couriers.push({ id, home: randomPoint(random, CITY_RADIUS_METERS) });
  return { merchants, menus, couriers };
}

/** Distance between two points in metres (haversine). */
export function distanceMeters(a: Point, b: Point): number {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}
