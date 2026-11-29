import { highlightOnHover } from './motion';

/*
 * Grouped rows (docs/web/DESIGN.md, Grouped rows): the list shape for places to go, shared by Merchants and Your
 * orders. A screen composes the list, its rows, the whole-row link and the Chevron, and lays out the row's own content
 * itself.
 */

/** The list: one raised block with 12px corners, rows split by hairlines, a row's hover clipped to the corners. */
export const groupedList = 'divide-y divide-hairline overflow-hidden rounded-panel bg-raised';

/**
 * The focus ring of a whole-row link, drawn on the row: the global ring (2px ink) sits on the link's own box, which is
 * only its text, so the row takes it instead, inside its edge (a ring outside would be clipped by the list's rounded
 * corners and drawn over by the next row) and with the list's corner radius so the corners do not clip it either.
 */
const rowFocusRing = 'has-focus-visible:rounded-panel has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ink';

/**
 * One row: at least 64px tall with 16px sides, and canvas under the pointer. It is the positioning box for `rowLink`,
 * so the whole row opens the link, and it shows the ring when that link has keyboard focus.
 */
export const groupedRow = `relative min-h-16 px-4 py-3 ${highlightOnHover} ${rowFocusRing}`;

/**
 * On the row's one link: stretches the link's hit area over the whole row, so the row opens from anywhere on it, and
 * hands the focus ring to the row (`groupedRow`), so the ring surrounds what the pointer can press.
 */
export const rowLink = 'after:absolute after:inset-0 focus-visible:outline-none';
