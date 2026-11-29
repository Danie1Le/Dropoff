import { useEffect, useRef } from 'react';

/**
 * Keeps keyboard focus clear of a bar stuck to the bottom of the viewport (WCAG 2.4.11 Focus Not Obscured): publishes
 * the bar's real height, safe area and wrapped lines included, as `--bar-clearance`, which index.css turns into the
 * page's `scroll-padding-bottom`. Attach the returned ref to the bar; the property is removed when the bar goes.
 */
export function useBarClearance<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const bar = ref.current;
    if (!bar) return;
    const root = document.documentElement.style;
    const publish = () => {
      root.setProperty('--bar-clearance', `${String(bar.offsetHeight)}px`);
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      root.removeProperty('--bar-clearance');
    };
  }, []);
  return ref;
}
