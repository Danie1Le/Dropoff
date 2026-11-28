import L from 'leaflet';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { markerPosition } from '../test/leaflet';
import { useLeafletMap } from './useLeafletMap';
import { useMarker } from './useMarker';

const named = (name: string) =>
  L.divIcon({ className: '', html: `<span role="img" aria-label="${name}"></span>`, iconSize: [8, 8] });
const PIN = named('Pin');
const FLAG = named('Flag');

/** A map with one marker on it. */
function MapWithMarker({
  point,
  icon = PIN,
  identity,
}: {
  point?: { lat?: number; lng?: number };
  icon?: L.DivIcon;
  identity?: number;
}) {
  const { ref, map } = useLeafletMap();
  useMarker(map, point, icon, 0, identity);
  return <div ref={ref} />;
}

describe('useMarker', () => {
  it('shows the marker only while its point is known', () => {
    const { rerender } = render(<MapWithMarker point={{ lat: 30.27 }} />);
    expect(screen.queryByRole('img', { name: 'Pin' })).not.toBeInTheDocument();

    rerender(<MapWithMarker point={{ lat: 30.27, lng: -97.74 }} />);
    expect(screen.getByRole('img', { name: 'Pin' })).toBeInTheDocument();

    rerender(<MapWithMarker />);
    expect(screen.queryByRole('img', { name: 'Pin' })).not.toBeInTheDocument();
  });

  it('moves the same marker to a new point, so the move can be animated', () => {
    const { rerender } = render(<MapWithMarker point={{ lat: 30.27, lng: -97.74 }} />);
    const pin = screen.getByRole('img', { name: 'Pin' });
    const before = markerPosition(pin);

    rerender(<MapWithMarker point={{ lat: 30.29, lng: -97.72 }} />);

    expect(screen.getByRole('img', { name: 'Pin' })).toBe(pin);
    expect(markerPosition(pin)).not.toBe(before);
  });

  it('replaces the marker, at the new point, when its identity changes', () => {
    const { rerender } = render(<MapWithMarker point={{ lat: 30.27, lng: -97.74 }} identity={7} />);
    const old = screen.getByRole('img', { name: 'Pin' });

    rerender(<MapWithMarker point={{ lat: 30.29, lng: -97.72 }} identity={9} />);

    const replacement = screen.getByRole('img', { name: 'Pin' });
    expect(replacement).not.toBe(old);
    expect(old).not.toBeInTheDocument();
    expect(markerPosition(replacement)).not.toBe(markerPosition(old));
  });

  it('draws the new icon at the same point when the icon changes', () => {
    const { rerender } = render(<MapWithMarker point={{ lat: 30.27, lng: -97.74 }} />);
    const before = markerPosition(screen.getByRole('img', { name: 'Pin' }));

    rerender(<MapWithMarker point={{ lat: 30.27, lng: -97.74 }} icon={FLAG} />);

    expect(screen.queryByRole('img', { name: 'Pin' })).not.toBeInTheDocument();
    expect(markerPosition(screen.getByRole('img', { name: 'Flag' }))).toBe(before);
  });

  it('stacks a marker given a z-index offset above one further south, which Leaflet would draw on top', () => {
    function TwoMarkers() {
      const { ref, map } = useLeafletMap();
      useMarker(map, { lat: 30.27, lng: -97.74 }, PIN);
      useMarker(map, { lat: 30.28, lng: -97.74 }, FLAG, 1000);
      return <div ref={ref} />;
    }
    render(<TwoMarkers />);
    const zIndexOf = (name: string) =>
      Number(screen.getByRole('img', { name }).closest<HTMLElement>('.leaflet-marker-icon')?.style.zIndex);

    expect(zIndexOf('Flag')).toBeGreaterThan(zIndexOf('Pin'));
  });
});
