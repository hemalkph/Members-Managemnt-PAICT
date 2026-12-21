// Pattern from Beautiful UI, Insight Cards (https://www.beautifului.dev).
// Copyright (c) 2026 Shane Levine, MIT.
// Changed: one quiet row of facts instead of a feed, each with the number of students behind it. No icons or sparklines.

export function InsightCards({
  label,
  items,
}: {
  label: string;
  /** Without onSelect a fact is plain text (read-only pages). */
  items: { text: string; base: string; onSelect?: () => void }[];
}) {
  return (
    <ul
      aria-label={label}
      className="bg-card divide-y overflow-hidden rounded-xl border lg:flex lg:divide-x lg:divide-y-0"
    >
      {items.map((i) => (
        <li key={i.text} className="flex-1">
          {i.onSelect ? (
            <button
              type="button"
              onClick={i.onSelect}
              className="hover:bg-muted/40 focus-visible:ring-ring/50 grid h-full w-full content-start gap-1 rounded-xl px-4 py-3 text-left text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-inset"
            >
              <span>{i.text}</span>
              <span className="text-muted-foreground text-xs">{i.base}</span>
            </button>
          ) : (
            <div className="grid h-full content-start gap-1 px-4 py-3 text-sm">
              <span>{i.text}</span>
              <span className="text-muted-foreground text-xs">{i.base}</span>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
