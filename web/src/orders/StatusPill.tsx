import { pill } from '../ui/pill';

/**
 * An order's status in words, as a pill (DESIGN.md, Status pill): the same on the order page and in order lists. The
 * caller words the status (`statusText`, or `describeStatus` while tracking live).
 */
export function StatusPill({ label }: { label: string }) {
  return <span className={`${pill} text-accent`}>{label}</span>;
}
