/**
 * An order's status in words (docs/web/DESIGN.md, Status text): plain Subhead in ink-2 with no border or fill, the
 * same on the order page and in order lists, so only links look clickable. Wording: `statusText`.
 */
export function StatusPill({ label }: { label: string }) {
  return <span className="text-subhead text-ink-2">{label}</span>;
}
