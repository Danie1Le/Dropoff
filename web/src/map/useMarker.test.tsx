import L from 'leaflet';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useLeafletMap } from './useLeafletMap';
import { useMarker } from './useMarker';

const named = (name: string) =>
  L.divIcon({ className: '', html: `<span role="img" aria-label="${name}"></span>`, iconSize: [8, 8] });
const PIN = named('Pin');
const FLAG = named('Flag');

/** A map with one marker on it. */
function MapWithMarker({ point, icon = PIN }: { point?: { lat?: number; lng?: number }; icon?: L.DivIcon }) {
  const { ref, map } = useLeafletMap();
  useMarker(map, point, icon);
  return <div ref={ref} />;
}

/** Where Leaflet put the marker drawing `img`: its position transform (or offsets where 3D transforms are off). */
function positionOf(img: HTMLElement) {
  const icon = img.closest<HTMLElement>('.leaflet-marker-icon');
  return icon?.style.transform || `${icon?.style.left ?? ''} ${icon?.style.top ?? ''}`;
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
    const before = positionOf(pin);

    rerender(<MapWithMarker point={{ lat: 30.29, lng: -97.72 }} />);

    expect(screen.getByRole('img', { name: 'Pin' })).toBe(pin);
    expect(positionOf(pin)).not.toBe(before);
  });

  it('draws the new icon at the same point when the icon changes', () => {
    const { rerender } = render(<MapWithMarker point={{ lat: 30.27, lng: -97.74 }} />);
    const before = positionOf(screen.getByRole('img', { name: 'Pin' }));

    rerender(<MapWithMarker point={{ lat: 30.27, lng: -97.74 }} icon={FLAG} />);

    expect(screen.queryByRole('img', { name: 'Pin' })).not.toBeInTheDocument();
    expect(positionOf(screen.getByRole('img', { name: 'Flag' }))).toBe(before);
  });
});
