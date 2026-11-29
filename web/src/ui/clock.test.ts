import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatClock } from './clock';

// Vitest runs with TZ=UTC (vite.config.ts), so these instants read the same on every machine.
describe('formatClock', () => {
  it.each([
    ['2026-11-28T22:35:00Z', '10:35 PM'],
    ['2026-11-28T12:00:00Z', '12:00 PM'],
    ['2026-11-28T00:05:00Z', '12:05 AM'],
    ['2026-11-28T23:59:59Z', '11:59 PM'],
    ['2026-11-28T09:07:00Z', '9:07 AM'],
  ])('reads %s as %s', (instant, shown) => {
    // ICU may put a narrow no-break space before AM/PM; compare with every space kind folded.
    expect(formatClock(instant).replace(/\s/g, ' ')).toBe(shown);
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
      expect(inZone(instant).replace(/\s/g, ' ')).toBe(shown);
    });
  });
});
