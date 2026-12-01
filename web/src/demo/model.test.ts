import { describe, expect, it } from 'vitest';
import { AFTER, courierAt, nearestFreeCourier, statusAt, type Journey } from './journey';
import { DOWNTOWN, distanceMeters, makeWorld } from './world';

const T0 = Date.parse('2026-11-30T12:00:00Z');

describe('the demo world', () => {
  it('is the same for the same seed and different for another', () => {
    expect(makeWorld(42)).toEqual(makeWorld(42));
    expect(makeWorld(42).couriers).not.toEqual(makeWorld(7).couriers);
  });

  it('has the simulator’s 10 merchants within 4 km, 8 items each at $4.99 to $19.99, and 30 couriers within 8 km', () => {
    const world = makeWorld(42);
    expect(world.merchants.map((m) => m.name)).toContain('Congress Tacos');
    expect(world.merchants).toHaveLength(10);
    for (const merchant of world.merchants) {
      expect(distanceMeters(DOWNTOWN, { lat: merchant.lat ?? 0, lng: merchant.lng ?? 0 })).toBeLessThanOrEqual(4_000);
      const menu = world.menus.get(merchant.id ?? 0) ?? [];
      expect(menu).toHaveLength(8);
      for (const item of menu) {
        expect(item.priceCents).toBeGreaterThanOrEqual(499);
        expect(item.priceCents).toBeLessThanOrEqual(1999);
        expect((item.priceCents ?? 0) % 100).toBe(99);
      }
    }
    expect(world.couriers).toHaveLength(30);
    for (const courier of world.couriers) expect(distanceMeters(DOWNTOWN, courier.home)).toBeLessThanOrEqual(8_000);
  });
});

describe('a journey', () => {
  const journey: Journey = {
    placedAt: T0,
    courierId: 7,
    courierStart: { lat: 30.3, lng: -97.7 },
    merchant: { lat: 30.27, lng: -97.74 },
    drop: { lat: 30.25, lng: -97.72 },
  };

  it('goes through the real status flow and is delivered within 30 s', () => {
    expect(statusAt(journey, T0)).toBe('PLACED');
    expect(statusAt(journey, T0 + AFTER.ACCEPTED)).toBe('ACCEPTED');
    expect(statusAt(journey, T0 + AFTER.PREPARING)).toBe('PREPARING');
    expect(statusAt(journey, T0 + AFTER.READY)).toBe('READY');
    expect(statusAt(journey, T0 + AFTER.PICKED_UP)).toBe('PICKED_UP');
    expect(statusAt(journey, T0 + AFTER.DELIVERED)).toBe('DELIVERED');
    expect(AFTER.DELIVERED).toBeLessThanOrEqual(30_000);
  });

  it('shows the courier from assignment, at the merchant for pickup and gone once delivered', () => {
    expect(courierAt(journey, T0 + AFTER.READY)).toBeUndefined();
    expect(courierAt(journey, T0 + AFTER.COURIER_ASSIGNED)).toEqual(journey.courierStart);
    expect(courierAt(journey, T0 + AFTER.PICKED_UP)).toEqual(journey.merchant);
    const halfway = courierAt(journey, T0 + (AFTER.PICKED_UP + AFTER.DELIVERED) / 2);
    expect(halfway?.lat).toBeCloseTo((journey.merchant.lat + journey.drop.lat) / 2);
    expect(courierAt(journey, T0 + AFTER.DELIVERED)).toBeUndefined();
  });

  it('stops at Cancelled and never gets a courier once cancelled', () => {
    const cancelled = { ...journey, cancelledAt: T0 + 4_000 };
    expect(statusAt(cancelled, T0 + 3_500)).toBe('ACCEPTED');
    expect(statusAt(cancelled, T0 + 60_000)).toBe('CANCELLED');
    expect(courierAt(cancelled, T0 + AFTER.PICKED_UP)).toBeUndefined();
  });

  it('is offered to the nearest courier not busy with another order', () => {
    const couriers = [
      { id: 1, home: { lat: 30.27, lng: -97.74 } },
      { id: 2, home: { lat: 30.28, lng: -97.74 } },
    ];
    const merchant = { lat: 30.27, lng: -97.74 };
    expect(nearestFreeCourier(couriers, merchant, T0, []).id).toBe(1);
    const busy = { ...journey, courierId: 1 };
    expect(nearestFreeCourier(couriers, merchant, T0 + 1_000, [busy]).id).toBe(2);
    expect(nearestFreeCourier(couriers, merchant, T0 + AFTER.DELIVERED, [busy]).id).toBe(1);
  });
});
