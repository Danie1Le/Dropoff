import { highlightOnHover } from './motion';

/*
 * Grouped rows (docs/web/DESIGN.md, Grouped rows): the one list shape, shared by Merchants and Your orders. A screen
 * composes the list, its rows, the whole-row link and the Chevron, and lays out the row's own content itself.
 */

/** The list: one raised block with 12px corners, rows split by hairlines, a row's hover clipped to the corners. */
export const groupedList = 'divide-y divide-hairline overflow-hidden rounded-panel bg-raised';

/**
 * One row: at least 64px tall with 16px sides, and canvas under the pointer. It is the positioning box for `rowLink`,
 * so the whole row opens the link.
 */
export const groupedRow = `relative min-h-16 px-4 py-3 ${highlightOnHover}`;

/** On the row's one link: stretches the link's hit area over the whole row, so the row opens from anywhere on it. */
export const rowLink = 'after:absolute after:inset-0';
