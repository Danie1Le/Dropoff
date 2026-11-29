/**
 * Placeholder rows in the shape of a list of rows (a menu, an order's lines) while it loads; the status line, read
 * only by screen readers, says what is loading. On a page that already has its one status region (the order page's
 * Connection indicator, docs/web/DESIGN.md) `announce={false}` keeps the label as plain screen-reader text.
 */
export function LoadingRows({ label, announce = true }: { label: string; announce?: boolean }) {
  return (
    <>
      <p role={announce ? 'status' : undefined} className="sr-only">
        {label}
      </p>
      <ul aria-hidden="true" className="divide-y divide-hairline border-y border-hairline">
        {Array.from({ length: 4 }, (_, i) => (
          <li key={i} className="flex animate-pulse items-center justify-between gap-4 py-4">
            <div className="h-6 w-1/2 rounded-control bg-raised" />
            <div className="h-6 w-16 rounded-control bg-raised" />
          </li>
        ))}
      </ul>
    </>
  );
}
