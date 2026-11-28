import L from 'leaflet';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_AREA } from './demoArea';
import { useLeafletMap } from './useLeafletMap';

/** The smallest screen that uses the map: an empty frame. */
function MapFrame() {
  const { ref } = useLeafletMap();
  return <div ref={ref} />;
}

/** A ResizeObserver whose callback the test fires by hand. */
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  observed: Element[] = [];
  disconnected = false;
  constructor(private readonly callback: () => void) {
    FakeResizeObserver.instances.push(this);
  }
  observe(element: Element) {
    this.observed.push(element);
  }
  disconnect() {
    this.disconnected = true;
  }
  fire() {
    this.callback();
  }
}

/** The observer the hook created for the frame just rendered. */
function frameObserver(): FakeResizeObserver {
  const observer = FakeResizeObserver.instances[0];
  if (!observer) throw new Error('the hook did not observe its frame');
  return observer;
}

describe('useLeafletMap', () => {
  beforeEach(() => {
    FakeResizeObserver.instances = [];
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('re-measures the map when its frame changes size and stops watching on unmount', () => {
    const invalidateSize = vi.spyOn(L.Map.prototype, 'invalidateSize');
    const { container, unmount } = render(<MapFrame />);
    const observer = frameObserver();
    expect(observer.observed).toEqual([container.firstChild]);

    observer.fire();
    expect(invalidateSize).toHaveBeenCalledTimes(1);

    unmount();
    expect(observer.disconnected).toBe(true);
  });

  it('fits the demo area once the frame has a size, and leaves the reader\'s view alone after that', () => {
    const fitBounds = vi.spyOn(L.Map.prototype, 'fitBounds');
    const getSize = vi.spyOn(L.Map.prototype, 'getSize').mockReturnValue(L.point(0, 0));
    render(<MapFrame />);
    const observer = frameObserver();

    observer.fire();
    expect(fitBounds).not.toHaveBeenCalled();

    getSize.mockReturnValue(L.point(288, 162));
    observer.fire();
    observer.fire();
    expect(fitBounds).toHaveBeenCalledTimes(1);
    const bounds = fitBounds.mock.lastCall?.[0] as L.LatLngBounds;
    expect(bounds.getCenter().distanceTo(DEMO_AREA.center)).toBeLessThan(1);
    expect(bounds.getNorthEast().distanceTo(bounds.getSouthWest())).toBeGreaterThan(2 * DEMO_AREA.radiusMeters);
  });

  describe('tile source', () => {
    /** Renders a fresh copy of the hook, which reads its build-time settings at load, and returns the tile layer call. */
    async function tileLayerCall(env: Record<string, string>) {
      for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
      vi.resetModules();
      const tileLayer = vi.spyOn(L, 'tileLayer');
      const { useLeafletMap: freshHook } = await import('./useLeafletMap');
      function Frame() {
        const { ref } = freshHook();
        return <div ref={ref} />;
      }
      render(<Frame />);
      const [url, options] = tileLayer.mock.lastCall ?? [];
      return { url, attribution: options?.attribution };
    }

    afterEach(() => vi.unstubAllEnvs());

    it('uses OpenStreetMap and its credit when the variables are empty', async () => {
      const { url, attribution } = await tileLayerCall({ VITE_TILE_URL: '', VITE_TILE_ATTRIBUTION: '' });
      expect(url).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
      expect(attribution).toContain('OpenStreetMap');
    });

    it('takes the tile URL and its credit from the build', async () => {
      const { url, attribution } = await tileLayerCall({
        VITE_TILE_URL: 'https://tiles.example.test/{z}/{x}/{y}.png',
        VITE_TILE_ATTRIBUTION: 'Tiles by Example',
      });
      expect(url).toBe('https://tiles.example.test/{z}/{x}/{y}.png');
      expect(attribution).toBe('Tiles by Example');
    });
  });
});
