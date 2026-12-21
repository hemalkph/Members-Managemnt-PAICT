"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2Icon, HandIcon, MinusIcon, PlusIcon, PrinterIcon, RotateCcwIcon, ShieldAlertIcon } from "lucide-react";
import { toast } from "sonner";
import { SyncStatus } from "@/components/21st/sync-status";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { rackPlace } from "@/components/post/post-pick-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { claimPostTrayAction, savePostPackedAction, undoPostPackedAction } from "@/lib/actions/post";
import { trayLetter } from "@/lib/post/contents";
import type { PackingTray, TrayState } from "@/lib/post/queries";

/** Active bulk tray bench: giant remaining count, book quantities, bounded +10/+25/All, explicit save and undo. */
export function BulkCount({
  roundId,
  tray,
  canPack,
  canLabel,
  isCoordinator,
  packing,
  floorMode,
  onTrayUpdated,
  onSyncNeeded,
}: {
  roundId: string;
  tray: PackingTray;
  canPack: boolean;
  canLabel: boolean;
  isCoordinator: boolean;
  packing: boolean;
  floorMode: boolean;
  onTrayUpdated: (next: TrayState, opts?: { undoDelta?: number; resetUndo?: boolean; mine?: boolean }) => void;
  onSyncNeeded: () => void;
}) {
  const letter = trayLetter(tray.tray - 1);
  const [proposed, setProposed] = useState<string>(tray.remaining > 0 ? String(Math.min(10, tray.remaining)) : "");
  const [syncState, setSyncState] = useState<"synced" | "saving" | "look">("synced");
  const [syncText, setSyncText] = useState("Up to date");
  const [busy, setBusy] = useState(false);

  // One request ID per pending save attempt so a network retry counts once.
  const pendingReq = useRef<{ key: string; id: string } | null>(null);
  const undoReq = useRef<{ version: number; id: string } | null>(null);

  // Keep proposed within bounds when switching trays or after a confirmed save, without clearing failed input.
  const prevTray = useRef(tray.tray);
  useEffect(() => {
    if (prevTray.current !== tray.tray) {
      prevTray.current = tray.tray;
      pendingReq.current = null;
      undoReq.current = null;
      setProposed(tray.remaining > 0 ? String(Math.min(10, tray.remaining)) : "");
      setSyncState("synced");
      setSyncText("Up to date");
    }
  }, [tray.tray, tray.remaining]);

  const parsed = /^\d+$/.test(proposed.trim()) ? Number(proposed.trim()) : 0;
  const validQty = parsed >= 1 && parsed <= tray.remaining;
  const blockedByOther = Boolean(tray.owner && !tray.mine);
  const editable = packing && canPack && tray.remaining > 0 && !blockedByOther;
  const pct = tray.total > 0 ? Math.round((tray.packed / tray.total) * 100) : 100;

  const bump = (delta: number) => {
    const base = /^\d+$/.test(proposed.trim()) ? Number(proposed.trim()) : 0;
    const next = Math.max(1, Math.min(tray.remaining, base + delta));
    setProposed(String(next));
  };

  const setExact = (n: number) => setProposed(String(Math.max(1, Math.min(tray.remaining, n))));

  const claim = async (takeover: boolean) => {
    setBusy(true);
    setSyncState("saving");
    setSyncText(takeover ? "Taking over tray…" : "Claiming tray…");
    const res = await claimPostTrayAction({ round_id: roundId, tray: tray.tray, takeover });
    setBusy(false);
    if (!res.ok) {
      setSyncState("look");
      setSyncText("Retry");
      toast.error(res.error);
      onSyncNeeded();
      return false;
    }
    setSyncState("synced");
    setSyncText("Saved");
    toast.success(res.message);
    onTrayUpdated(res.data!, { mine: true });
    onSyncNeeded();
    return true;
  };

  const savePacked = async (): Promise<boolean> => {
    if (!validQty || busy) return false;
    const key = `${roundId}:${tray.tray}:${tray.version}:${parsed}`;
    if (pendingReq.current?.key !== key) {
      pendingReq.current = { key, id: crypto.randomUUID() };
    }
    setBusy(true);
    setSyncState("saving");
    setSyncText("Saving…");
    const res = await savePostPackedAction({
      round_id: roundId,
      tray: tray.tray,
      qty: parsed,
      version: tray.version,
      request_id: pendingReq.current.id,
    });
    setBusy(false);
    if (!res.ok) {
      // Preserve the entered number and request ID so the operator can retry safely after reconnect.
      setSyncState("look");
      setSyncText("Retry");
      toast.error(res.error);
      onSyncNeeded();
      return false;
    }
    pendingReq.current = null;
    setSyncState("synced");
    setSyncText("Saved");
    toast.success(`Tray ${letter}: saved ${parsed} packed`);
    const nextRem = res.data!.remaining;
    setProposed(nextRem > 0 ? String(Math.min(parsed, nextRem)) : "");
    onTrayUpdated(res.data!, { undoDelta: parsed, mine: true });
    onSyncNeeded();
    return true;
  };

  const undoLast = async () => {
    if (!tray.undo || busy) return false;
    if (undoReq.current?.version !== tray.version) {
      undoReq.current = { version: tray.version, id: crypto.randomUUID() };
    }
    setBusy(true);
    setSyncState("saving");
    setSyncText("Undoing…");
    const res = await undoPostPackedAction({
      round_id: roundId,
      tray: tray.tray,
      version: tray.version,
      request_id: undoReq.current.id,
    });
    setBusy(false);
    if (!res.ok) {
      setSyncState("look");
      setSyncText("Retry");
      toast.error(res.error);
      onSyncNeeded();
      return false;
    }
    undoReq.current = null;
    setSyncState("synced");
    setSyncText("Saved");
    toast.success(res.message);
    setProposed(String(Math.min(10, res.data!.remaining)));
    onTrayUpdated(res.data!, { resetUndo: true });
    onSyncNeeded();
    return true;
  };

  return (
    <Card className="gap-4 py-5">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 px-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              Tray {letter}
            </Badge>
            <CardTitle className="text-lg">
              {tray.items.length} title{tray.items.length === 1 ? "" : "s"} per parcel
            </CardTitle>
            {tray.owner && (
              <Badge variant={tray.mine ? "secondary" : "warning"}>
                {tray.mine ? "Claimed by you" : `Owned by ${tray.owner}`}
              </Badge>
            )}
          </div>
          <CardDescription className="tabular-nums">
            {tray.packed} of {tray.total} packed ({pct}%)
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <SyncStatus state={syncState} label={syncText} className="text-xs" />
        </div>
      </CardHeader>

      <CardContent className="space-y-5 px-5">
        {/* Largest figure at the bench: how many remain */}
        <div className="bg-muted/40 flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4">
          <div className="space-y-0.5">
            <p className="text-muted-foreground text-xs font-medium">Still to make in Tray {letter}</p>
            <p className="text-3xl font-medium tracking-tight tabular-nums sm:text-4xl" aria-live="polite">
              {tray.remaining === 0 ? (
                <span className="text-success inline-flex items-center gap-2 text-2xl sm:text-3xl">
                  <CheckCircle2Icon className="size-7" /> Tray {letter} packed
                </span>
              ) : (
                <>
                  Make{" "}
                  {floorMode ? (
                    <span className="font-mono">{tray.remaining}</span>
                  ) : (
                    <SlidingNumber number={tray.remaining} />
                  )}{" "}
                  more
                </>
              )}
            </p>
          </div>
          {tray.remaining === 0 && canLabel && packing && (
            <Button asChild size="lg">
              <Link href={`/admin/post/${roundId}/print?tray=${tray.tray}`}>
                <PrinterIcon /> Print {tray.total} matching labels
              </Link>
            </Button>
          )}
        </div>

        <Progress value={pct} aria-label={`Tray ${letter} packing progress`} />

        {/* Exact books per parcel, whole tray, and still needed */}
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm tabular-nums">
            <thead className="bg-muted/50 text-muted-foreground text-xs">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Tute</th>
                <th className="hidden px-3 py-2 text-left font-medium sm:table-cell">Rack</th>
                <th className="px-3 py-2 text-right font-medium">Each</th>
                <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">Full tray</th>
                <th className="px-3 py-2 text-right font-medium">Needed</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {tray.items.map((item) => (
                <tr key={item.tute_id}>
                  <td className="px-3 py-2.5 font-medium">
                    {item.name}
                    <span className="text-muted-foreground block text-xs font-normal sm:hidden">{rackPlace(item.rack_shelf, item.rack_slot)}</span>
                  </td>
                  <td className="text-muted-foreground hidden px-3 py-2.5 whitespace-nowrap sm:table-cell">{rackPlace(item.rack_shelf, item.rack_slot)}</td>
                  <td className="px-3 py-2.5 text-right">{item.qty}</td>
                  <td className="hidden px-3 py-2.5 text-right sm:table-cell">{item.qty * tray.total}</td>
                  <td className="px-3 py-2.5 text-right font-medium">{item.qty * tray.remaining}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Claim / takeover guard when another staff member owns the tray */}
        {packing && canPack && blockedByOther && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <span className="inline-flex items-center gap-2 text-amber-900 dark:text-amber-200">
              <ShieldAlertIcon className="size-4 shrink-0" />
              {tray.owner} is currently packing Tray {letter}.
            </span>
            {isCoordinator && (
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void claim(true)}>
                <HandIcon /> Take over tray
              </Button>
            )}
          </div>
        )}

        {/* Unclaimed convenience button (first save also auto-claims) */}
        {packing && canPack && !tray.owner && tray.remaining > 0 && (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Claim Tray {letter} so no one else counts the same stack.</span>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void claim(false)}>
              <HandIcon /> Claim tray
            </Button>
          </div>
        )}

        {/* Quick bulk count controls: +10, +25, All remaining adjust proposed number; Save records once */}
        {editable && (
          <div className="space-y-3 rounded-xl border p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="space-y-1.5">
                <Label htmlFor={`packed-now-${tray.tray}`}>Packed now (1 to {tray.remaining})</Label>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-11"
                    aria-label="Decrease count"
                    disabled={busy || parsed <= 1}
                    onClick={() => bump(-1)}
                  >
                    <MinusIcon />
                  </Button>
                  <Input
                    id={`packed-now-${tray.tray}`}
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={proposed}
                    onChange={(e) => setProposed(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    onKeyDown={(e) => {
                      // IME-safe Enter handling per Modern Web Guidance
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        if (validQty) void savePacked();
                      }
                    }}
                    className="h-11 w-24 text-center font-mono text-lg tabular-nums"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="size-11"
                    aria-label="Increase count"
                    disabled={busy || parsed >= tray.remaining}
                    onClick={() => bump(1)}
                  >
                    <PlusIcon />
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 px-3.5 tabular-nums"
                  disabled={busy || parsed + 10 > tray.remaining}
                  onClick={() => bump(10)}
                >
                  +10
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 px-3.5 tabular-nums"
                  disabled={busy || parsed + 25 > tray.remaining}
                  onClick={() => bump(25)}
                >
                  +25
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 px-3.5 tabular-nums"
                  disabled={busy || parsed === tray.remaining}
                  onClick={() => setExact(tray.remaining)}
                >
                  All remaining ({tray.remaining})
                </Button>
              </div>
            </div>

            {parsed > tray.remaining && (
              <p className="text-destructive text-xs">Only {tray.remaining} left to pack in Tray {letter}.</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {tray.undo ? (
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void undoLast()}>
                  <RotateCcwIcon /> Undo last {tray.undo}
                </Button>
              ) : (
                <span className="text-muted-foreground text-xs">Quick buttons set the count; press Save to record it.</span>
              )}
              <StatefulButton
                onClick={savePacked}
                doneLabel="Saved"
                disabled={!validQty || busy}
                className="min-h-11 min-w-44"
              >
                Save {validQty ? parsed : ""} packed
              </StatefulButton>
            </div>
          </div>
        )}

        {/* Allow undo even after hitting 0 remaining (while labels are still unapplied) */}
        {packing && canPack && tray.remaining === 0 && tray.undo && !blockedByOther && (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">Need to fix the last count before labels go on?</span>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void undoLast()}>
              <RotateCcwIcon /> Undo last {tray.undo}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
