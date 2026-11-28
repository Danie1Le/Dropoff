import { useEffect, useRef } from 'react';

/**
 * The 1-based page in the address (`?page=2`); anything that is not a page the services accept reads as 1. The
 * merchant list and Your orders page the same way.
 */
export function pageFrom(params: URLSearchParams): number {
  const page = Number(params.get('page'));
  // The services take a zero-based page that fits a Java int.
  return Number.isInteger(page) && page >= 1 && page <= 2 ** 31 ? page : 1;
}

/**
 * Returns a ref for the heading to focus when the page shown changes (not when the first one arrives). The paging link
 * the user pressed can disappear with the new page (no "Next page" on the last one), which would drop focus to the
 * document; focusing the heading keeps their place and scrolls the new page to its top.
 */
export function useFocusOnPageChange(shownPage: number | undefined) {
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(shownPage);
  useEffect(() => {
    if (shownPage !== undefined && previous.current !== undefined && shownPage !== previous.current) {
      heading.current?.focus();
    }
    previous.current = shownPage;
  }, [shownPage]);
  return heading;
}
