import { pill } from '../ui/pill';

/**
 * A status label as a pill (docs/web/DESIGN.md, Status pill): the same on the order page and in order lists.
 * Wording: `statusText`.
 */
export function StatusPill({ label }: { label: string }) {
  return <span className={`${pill} text-accent`}>{label}</span>;
}
