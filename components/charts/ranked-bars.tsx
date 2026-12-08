import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { rankRows } from "./data";

export type RankedRow = {
  key: string;
  label: string;
  /** Sets the bar's length and the order. */
  value: number;
  /** The part of the bar drawn in blue. Leave out to draw the whole bar blue. */
  accent?: number;
  /** What the right-hand column shows. Defaults to the formatted value. */
  figure?: ReactNode;
  /** A muted line under the label. */
  sub?: ReactNode;
  href?: string;
};

/**
 * A ranked list with one thin bar per row, biggest first. The top rows show; the rest wait
 * behind "Show all", a native <details>, so the list needs no JavaScript.
 */
export function RankedBars({
  rows,
  format = (n) => n.toLocaleString(),
  limit = 8,
  empty = "Nothing to rank yet",
  head,
  onSelect,
}: {
  rows: RankedRow[];
  format?: (n: number) => string;
  limit?: number;
  empty?: string;
  /** Column labels: the list and the figure. */
  head?: [string, string];
  /** Makes rows buttons (client pages only). */
  onSelect?: (key: string) => void;
}) {
  if (rows.length === 0) return <p className="text-muted-foreground py-8 text-center text-sm">{empty}</p>;
  const { shown, rest } = rankRows(rows, limit);
  const max = Math.max(1, ...rows.map((r) => r.value));

  const item = (r: RankedRow) => {
    const body = (
      <>
        <span className="min-w-0 flex-1 space-y-1.5">
          <span className="block truncate">{r.label}</span>
          {r.sub && <span className="text-muted-foreground block truncate text-xs">{r.sub}</span>}
          <span
            className="bg-muted-foreground/25 relative block h-1.5 overflow-hidden rounded-full"
            style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }}
          >
            <span
              className="bg-primary absolute inset-y-0 left-0 rounded-full"
              style={{ width: `${r.accent === undefined ? 100 : r.value > 0 ? (r.accent / r.value) * 100 : 0}%` }}
            />
          </span>
        </span>
        <span className="shrink-0 text-right font-mono text-sm tabular-nums">{r.figure ?? format(r.value)}</span>
      </>
    );
    const rowClass = "flex w-full items-center gap-4 rounded-md px-2 py-2 text-left text-sm";
    const interactive =
      "hover:bg-muted focus-visible:ring-ring/50 transition-colors outline-none focus-visible:ring-2";
    if (r.href) {
      return (
        <Link href={r.href} className={cn(rowClass, interactive)}>
          {body}
        </Link>
      );
    }
    if (onSelect) {
      return (
        <button type="button" onClick={() => onSelect(r.key)} className={cn(rowClass, interactive)}>
          {body}
        </button>
      );
    }
    return <div className={rowClass}>{body}</div>;
  };

  return (
    <div>
      {head && (
        <div className="text-muted-foreground mb-1 flex items-center justify-between gap-4 px-2 text-xs">
          <span>{head[0]}</span>
          <span>{head[1]}</span>
        </div>
      )}
      <ul className="space-y-0.5">
        {shown.map((r) => (
          <li key={r.key}>{item(r)}</li>
        ))}
      </ul>
      {rest.length > 0 && (
        <details className="group mt-1">
          <summary className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer list-none items-center gap-1 rounded-md px-2 py-1.5 text-sm transition-colors [&::-webkit-details-marker]:hidden">
            <ChevronRightIcon className="size-4 transition-transform group-open:rotate-90" />
            <span className="group-open:hidden">Show all {rows.length}</span>
            <span className="hidden group-open:inline">Show fewer</span>
          </summary>
          <ul className="mt-0.5 space-y-0.5">
            {rest.map((r) => (
              <li key={r.key}>{item(r)}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
