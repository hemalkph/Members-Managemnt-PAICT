"use client";

// Pattern from Beautiful UI, Records Table (https://www.beautifului.dev).
// Copyright (c) 2026 Shane Levine, MIT.
// Changed: a plain table with headings that sort, and a list in place of the table on phones.

import type { ReactNode } from "react";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { cn } from "@/lib/utils";

export type RecordColumn<T> = {
  key: string;
  label: string;
  /** Left out where the column cannot sort. */
  onSort?: () => void;
  sorted?: "ascending" | "descending";
  right?: boolean;
  className?: string;
  cell: (row: T) => ReactNode;
};

export function RecordsTable<T>({
  label,
  columns,
  rows,
  rowKey,
  phone,
}: {
  label: string;
  columns: RecordColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** The whole row on a phone, where a table would scroll sideways. */
  phone: (row: T) => ReactNode;
}) {
  const small = useMediaQuery("(max-width: 767px)");
  if (small)
    return (
      <ul aria-label={label} className="bg-card divide-y overflow-hidden rounded-xl border">
        {rows.map((r) => (
          <li key={rowKey(r)} data-row={rowKey(r)}>
            {phone(r)}
          </li>
        ))}
      </ul>
    );
  return (
    <div className="bg-card overflow-x-auto rounded-xl border">
      <table aria-label={label} className="w-full text-sm">
        <thead>
          <tr className="text-muted-foreground border-b text-xs">
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                aria-sort={c.sorted ?? (c.onSort ? "none" : undefined)}
                className={cn(
                  "h-10 px-3 font-normal whitespace-nowrap first:pl-4 last:pr-4",
                  c.right ? "text-right" : "text-left",
                  c.className,
                )}
              >
                {c.onSort ? (
                  <button
                    type="button"
                    onClick={c.onSort}
                    className={cn(
                      "hover:text-foreground focus-visible:ring-ring/50 inline-flex h-8 items-center gap-1 rounded-md outline-none focus-visible:ring-[3px]",
                      c.right && "flex-row-reverse",
                      c.sorted && "text-foreground",
                    )}
                  >
                    {c.label}
                    {c.sorted === "ascending" && <ArrowUpIcon aria-hidden className="size-3.5" strokeWidth={1.5} />}
                    {c.sorted === "descending" && <ArrowDownIcon aria-hidden className="size-3.5" strokeWidth={1.5} />}
                  </button>
                ) : (
                  c.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} data-row={rowKey(r)} className="hover:bg-muted/40 border-b last:border-b-0">
              {columns.map((c) => (
                <td key={c.key} className={cn("h-11 px-3 first:pl-4 last:pr-4", c.right && "text-right", c.className)}>
                  {c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
