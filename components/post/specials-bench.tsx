"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { CheckCircle2Icon, PrinterIcon, RotateCcwIcon, SparklesIcon } from "lucide-react";
import { toast } from "sonner";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { rackPlace } from "@/components/post/post-pick-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { savePostPackedAction, undoPostPackedAction } from "@/lib/actions/post";
import { trayLetter } from "@/lib/post/contents";
import type { PackingTray, TrayState } from "@/lib/post/queries";

/** Specials Bench: double sets, multi-card merges and previous-month packs verified individually. */
export function SpecialsBench({
  roundId,
  trays,
  canPack,
  canLabel,
  packing,
  onTrayUpdated,
  onSyncNeeded,
}: {
  roundId: string;
  trays: PackingTray[];
  canPack: boolean;
  canLabel: boolean;
  packing: boolean;
  onTrayUpdated: (tray: number, next: TrayState, opts?: { undoDelta?: number; resetUndo?: boolean; mine?: boolean }) => void;
  onSyncNeeded: () => void;
}) {
  const [busyTray, setBusyTray] = useState<number | null>(null);
  const requests = useRef(new Map<number, { key: string; id: string }>());

  if (trays.length === 0) return null;

  const remaining = trays.reduce((s, t) => s + t.remaining, 0);
  const readyToPrint = trays.some((t) => t.remaining === 0);

  const packOne = async (t: PackingTray): Promise<boolean> => {
    if (busyTray !== null || t.remaining <= 0) return false;
    const key = `${roundId}:${t.tray}:${t.version}:${t.remaining}`;
    if (requests.current.get(t.tray)?.key !== key) {
      requests.current.set(t.tray, { key, id: crypto.randomUUID() });
    }
    setBusyTray(t.tray);
    const res = await savePostPackedAction({
      round_id: roundId,
      tray: t.tray,
      qty: t.remaining,
      version: t.version,
      request_id: requests.current.get(t.tray)!.id,
    });
    setBusyTray(null);
    if (!res.ok) {
      toast.error(res.error);
      onSyncNeeded();
      return false;
    }
    requests.current.delete(t.tray);
    toast.success(`Special Tray ${trayLetter(t.tray - 1)} confirmed packed`);
    onTrayUpdated(t.tray, res.data!, { undoDelta: t.remaining, mine: true });
    onSyncNeeded();
    return true;
  };

  const undoOne = async (t: PackingTray) => {
    if (busyTray !== null || !t.undo) return;
    setBusyTray(t.tray);
    const res = await undoPostPackedAction({
      round_id: roundId,
      tray: t.tray,
      version: t.version,
      request_id: crypto.randomUUID(),
    });
    setBusyTray(null);
    if (!res.ok) {
      toast.error(res.error);
      onSyncNeeded();
      return;
    }
    toast.success(`Special Tray ${trayLetter(t.tray - 1)} marked unpacked`);
    onTrayUpdated(t.tray, res.data!, { resetUndo: true });
    onSyncNeeded();
  };

  return (
    <Card className="gap-3 border-amber-500/35 py-4">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-4">
        <div className="space-y-1">
          <CardTitle className="inline-flex items-center gap-2 text-base">
            <SparklesIcon className="size-4 text-amber-600 dark:text-amber-400" />
            Specials bench
          </CardTitle>
          <CardDescription>
            Double sets, multi-card merges and backlog requests stay separate from bulk stacks. Confirm each ticket individually against its tray code.
          </CardDescription>
        </div>
        {packing && canLabel && readyToPrint && (
          <Button asChild size="sm" variant="outline">
            <Link href={`/admin/post/${roundId}/print`}>
              <PrinterIcon /> Print specials sheet
            </Link>
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid grid-cols-[minmax(0,1fr)] gap-3 px-4 sm:grid-cols-2">
        {trays.map((t) => {
          const letter = trayLetter(t.tray - 1);
          const done = t.remaining === 0;
          return (
            <div
              key={t.tray}
              className="flex flex-col justify-between gap-3 rounded-xl border bg-amber-500/4 p-3.5"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="warning" className="font-mono">
                    Tray {letter} · Special
                  </Badge>
                  {done ? (
                    <span className="text-success inline-flex items-center gap-1 text-xs font-medium">
                      <CheckCircle2Icon className="size-3.5" /> Packed
                    </span>
                  ) : (
                    <span className="font-mono text-xs font-medium tabular-nums">
                      {t.remaining} parcel{t.remaining === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
                <ul className="divide-y text-sm">
                  {t.items.map((it) => (
                    <li key={it.tute_id} className="flex items-baseline justify-between gap-2 py-1.5">
                      <div className="min-w-0">
                        <p className="font-medium">{it.name}</p>
                        <p className="text-muted-foreground text-xs">{rackPlace(it.rack_shelf, it.rack_slot)}</p>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-medium tabular-nums">×{it.qty}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {packing && canPack && (
                <div className="flex items-center justify-end gap-2 border-t pt-2.5">
                  {done ? (
                    t.undo ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busyTray !== null}
                        onClick={() => void undoOne(t)}
                      >
                        <RotateCcwIcon /> Undo
                      </Button>
                    ) : (
                      <span className="text-muted-foreground text-xs">Ready for labelling</span>
                    )
                  ) : (
                    <StatefulButton
                      size="sm"
                      onClick={() => packOne(t)}
                      doneLabel="Packed"
                      disabled={busyTray !== null}
                    >
                      Confirm {t.remaining} packed
                    </StatefulButton>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
      {remaining === 0 && (
        <p className="text-muted-foreground px-4 text-xs">All special tickets are packed and kept separate from bulk stacks.</p>
      )}
    </Card>
  );
}
