/**
 * The trailing chevron of a linked grouped row (docs/web/DESIGN.md, Grouped rows): an ink-2 mark that says the row
 * opens something. It is decoration, hidden from assistive technology, because the row's link already says where it
 * goes.
 */
export function Chevron() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 8 14"
      className="h-3.5 w-2 shrink-0 fill-none stroke-ink-2 stroke-2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M1 1l6 6-6 6" />
    </svg>
  );
}
