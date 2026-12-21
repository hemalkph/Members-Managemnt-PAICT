"use client";

import { useState } from "react";
import { ChevronDownIcon, MapPinIcon, PrinterIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { monthLabel } from "@/lib/core/month";
import { trayLetter } from "@/lib/post/contents";
import type { PackingPickItem, PackingSummary } from "@/lib/post/queries";

export function rackPlace(shelf: number | null, slot: number | null): string {
  if (shelf === null && slot === null) return "—";
  if (shelf !== null && slot !== null) return `Shelf ${shelf} · Slot ${slot}`;
  return shelf !== null ? `Shelf ${shelf}` : `Slot ${slot}`;
}

/** Store-room pick list by title with rack locations, full target and remaining copies. */
export function PostPickList({
  summary,
  defaultOpen = false,
}: {
  summary: PackingSummary;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const totalBooks = summary.pick.reduce((s, p) => s + p.total, 0);
  const remainingBooks = summary.pick.reduce((s, p) => s + p.remaining, 0);

  return (
    <Card className="gap-2 py-4">
      <Collapsible open={open} onOpenChange={setOpen}>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4">
          <CollapsibleTrigger asChild>
            <button type="button" className="flex min-w-0 flex-1 basis-56 items-center gap-2 text-left">
              <ChevronDownIcon className={`text-muted-foreground size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
              <div className="min-w-0">
                <CardTitle className="text-base">Store-room pick list</CardTitle>
                <CardDescription className="tabular-nums">
                  {summary.pick.length} title{summary.pick.length === 1 ? "" : "s"} · {remainingBooks} still needed of {totalBooks} copies
                </CardDescription>
              </div>
            </button>
          </CollapsibleTrigger>
          <div className="flex items-center gap-2 print:hidden">
            <Badge variant={remainingBooks === 0 ? "success" : "secondary"} className="tabular-nums">
              {remainingBooks === 0 ? "All picked" : `${remainingBooks} left`}
            </Badge>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setOpen(true);
                requestAnimationFrame(() => window.print());
              }}
            >
              <PrinterIcon /> Print pick sheet
            </Button>
          </div>
        </CardHeader>
        <CollapsibleContent>
          <CardContent className="space-y-4 px-4 pt-2">
            {summary.pick.length === 0 ? (
              <p className="text-muted-foreground text-sm">No books in this round.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm tabular-nums">
                  <thead className="bg-muted/50 text-muted-foreground text-xs">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Tute</th>
                      <th className="px-3 py-2 text-left font-medium">Rack</th>
                      <th className="px-3 py-2 text-right font-medium">Full round</th>
                      <th className="px-3 py-2 text-right font-medium">Still needed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {summary.pick.map((item: PackingPickItem) => (
                      <tr key={item.tute_id}>
                        <td className="px-3 py-2 font-medium">{item.name}</td>
                        <td className="text-muted-foreground px-3 py-2 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            {(item.rack_shelf !== null || item.rack_slot !== null) && <MapPinIcon className="size-3.5" aria-hidden />}
                            {rackPlace(item.rack_shelf, item.rack_slot)}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">{item.total}</td>
                        <td className={`px-3 py-2 text-right font-medium ${item.remaining === 0 ? "text-success" : ""}`}>
                          {item.remaining}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Printable tray slips summary when staff click Print pick sheet */}
            <div className="hidden space-y-3 print:block">
              <h2 className="text-base font-medium">
                Tray slips · {summary.round.batch} · {monthLabel(summary.round.month)}{" "}
                {summary.round.kind === "main" ? "main round" : "top-up"}
              </h2>
              <div className="grid grid-cols-2 gap-3">
                {summary.trays.map((t) => (
                  <div key={t.tray} className="break-inside-avoid rounded-lg border p-3 text-xs">
                    <div className="flex items-center justify-between border-b pb-1.5 font-medium">
                      <span>
                        Tray {trayLetter(t.tray - 1)} {t.special ? "· Special" : "· Bulk"}
                      </span>
                      <span className="tabular-nums">
                        {t.remaining} left / {t.total} parcels
                      </span>
                    </div>
                    <ul className="mt-1.5 space-y-1">
                      {t.items.map((it) => (
                        <li key={it.tute_id} className="flex justify-between gap-2">
                          <span>
                            {it.name} ({rackPlace(it.rack_shelf, it.rack_slot)})
                          </span>
                          <span className="font-mono tabular-nums">
                            {it.qty}/parcel · {it.qty * t.total} total
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
