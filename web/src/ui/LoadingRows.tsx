import { groupedList } from './groupedRows';

/**
 * What is loading, for screen readers only. On a page that already has its one status region (the order page's
 * Connection indicator, docs/web/DESIGN.md) `announce={false}` keeps it as plain screen-reader text.
 */
function LoadingLabel({ label, announce }: { label: string; announce: boolean }) {
  return (
    <p role={announce ? 'status' : undefined} className="sr-only">
      {label}
    </p>
  );
}

/**
 * Placeholder rows in the shape of a list of rows on the canvas (a menu, an order's lines) while it loads: raised
 * blocks between hairlines, with a status line that says what is loading. `rowClassName` sizes a row, so a list can
 * match the height of its real rows.
 */
export function LoadingRows({
  label,
  announce = true,
  rowClassName = 'py-4',
}: {
  label: string;
  announce?: boolean;
  rowClassName?: string;
}) {
  return (
    <>
      <LoadingLabel label={label} announce={announce} />
      <ul aria-hidden="true" className="divide-y divide-hairline border-y border-hairline">
        {Array.from({ length: 4 }, (_, i) => (
          <li key={i} className={`flex animate-pulse items-center justify-between gap-4 ${rowClassName}`}>
            <div className="h-6 w-1/2 rounded-control bg-raised" />
            <div className="h-6 w-16 rounded-control bg-raised" />
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Placeholder rows in the grouped rows' shape (docs/web/DESIGN.md, Loading) while a page of them loads: `lists`
 * grouped lists of `rows` rows, each row two canvas bars, with a status line that says what is loading. `className`
 * lays the lists out and `listClassName` replaces the plain grouped list, as the page's own lists do.
 */
export function GroupedLoadingRows({
  label,
  rows,
  lists = 1,
  className,
  listClassName = groupedList,
}: {
  label: string;
  rows: number;
  lists?: number;
  className?: string;
  listClassName?: string;
}) {
  return (
    <>
      <LoadingLabel label={label} announce />
      <div className={className}>
        {Array.from({ length: lists }, (_, list) => (
          <ul key={list} aria-hidden="true" className={listClassName}>
            {Array.from({ length: rows }, (_, i) => (
              <li key={i} className="flex min-h-16 animate-pulse flex-col justify-center gap-2 px-4 py-3">
                <div className="h-4 w-2/3 rounded-control bg-canvas" />
                <div className="h-4 w-1/2 rounded-control bg-canvas" />
              </li>
            ))}
          </ul>
        ))}
      </div>
    </>
  );
}
