// Beautiful UI, Diff Table (https://www.beautifului.dev).
// Copyright (c) 2026 Shane Levine, MIT.
// Changed: one line per changed field with the old value beside the new one, and no timed entrance.

import { ArrowRightIcon } from "lucide-react";

export type DiffRow = { key: string; label: string; changes: [field: string, from: string, to: string][] };

/** Old and new values side by side. A value that was empty says so in words. */
export function DiffTable({ rows }: { rows: DiffRow[] }) {
  return (
    <table className="w-full table-fixed text-sm">
      <thead className="sr-only">
        <tr>
          <th scope="col">Student</th>
          <th scope="col">Changes</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} className="border-b align-top last:border-0">
            <th scope="row" className="w-2/5 truncate py-2 pr-3 text-left font-medium">
              {row.label}
            </th>
            <td className="space-y-1 py-2">
              {row.changes.map(([field, from, to]) => (
                <div key={field} className="flex flex-wrap items-center gap-x-2">
                  <span className="text-muted-foreground">{field}</span>
                  {from ? (
                    <del className="bg-destructive/10 text-destructive rounded-sm px-1 break-all">{from}</del>
                  ) : (
                    <span className="text-muted-foreground">empty</span>
                  )}
                  <ArrowRightIcon className="text-muted-foreground size-3.5" aria-label="becomes" />
                  <ins className="bg-success/10 rounded-sm px-1 break-all no-underline">{to || "empty"}</ins>
                </div>
              ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
