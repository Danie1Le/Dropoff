/**
 * Where Leaflet put the marker that draws `drawing` (an element inside its icon): the icon's position transform, or its
 * offsets where 3D transforms are off. Two markers at different spots read differently.
 */
export function markerPosition(drawing: HTMLElement): string {
  const icon = drawing.closest<HTMLElement>('.leaflet-marker-icon');
  return icon?.style.transform || `${icon?.style.left ?? ''} ${icon?.style.top ?? ''}`;
}
