import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatClock } from './clock';

/** What the clock reads, with every space kind folded: ICU may put a narrow no-break space before AM/PM. */
const read = (instant: string, now: string) => formatClock(instant, new Date(now)).replace(/\s/g, ' ');

// Vitest runs with TZ=UTC (vite.config.ts), so these instants read the same on every machine.
describe('formatClock', () => {
  it.each([
    ['2026-11-28T22:35:00Z', '10:35 PM'],
    ['2026-11-28T12:00:00Z', '12:00 PM'],
    ['2026-11-28T00:05:00Z', '12:05 AM'],
    ['2026-11-28T23:59:59Z', '11:59 PM'],
    ['2026-11-28T09:07:00Z', '9:07 AM'],
  ])('reads %s as %s on that day', (instant, shown) => {
    expect(read(instant, '2026-11-28T18:00:00Z')).toBe(shown);
  });

  it.each([
    ['the evening before', '2026-11-28T23:58:00Z', '2026-11-29T00:20:00Z', 'Nov 28, 11:58 PM'],
    ['a week before', '2026-11-21T22:35:00Z', '2026-11-28T22:35:00Z', 'Nov 21, 10:35 PM'],
    ['the same day a year before', '2025-11-28T22:35:00Z', '2026-11-28T22:35:00Z', 'Nov 28, 2025, 10:35 PM'],
  ])('adds the date to a time from another day: %s', (_, instant, now, shown) => {
    expect(read(instant, now)).toBe(shown);
  });

  describe('in the viewer time zone', () => {
    const originalZone = process.env.TZ;
    afterEach(() => {
      process.env.TZ = originalZone;
      vi.resetModules();
    });

    it.each([
      ['Asia/Kolkata', '2026-11-28T22:35:00Z', '4:05 AM'],
      ['America/Los_Angeles', '2026-11-28T22:35:00Z', '2:35 PM'],
    ])('reads the instant on the %s clock', async (zone, instant, shown) => {
      process.env.TZ = zone;
      vi.resetModules();
      const { formatClock: inZone } = await import('./clock');
      // The same day as the instant in each zone (in Kolkata already the 29th).
      expect(inZone(instant, new Date('2026-11-28T23:00:00Z')).replace(/\s/g, ' ')).toBe(shown);
    });
  });
});
