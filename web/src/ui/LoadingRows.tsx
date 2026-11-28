/**
 * Placeholder rows in the shape of a list of rows (a menu, an order's lines) while it loads; the status line, read
 * only by screen readers, says what is loading.
 */
export function LoadingRows({ label }: { label: string }) {
  return (
    <>
      <p role="status" className="sr-only">
        {label}
      </p>
      <ul aria-hidden="true" className="divide-y divide-line border-y border-line">
        {Array.from({ length: 4 }, (_, i) => (
          <li key={i} className="flex animate-pulse items-center justify-between gap-4 py-4">
            <div className="h-6 w-1/2 rounded-control bg-surface" />
            <div className="h-6 w-16 rounded-control bg-surface" />
          </li>
        ))}
      </ul>
    </>
  );
}
