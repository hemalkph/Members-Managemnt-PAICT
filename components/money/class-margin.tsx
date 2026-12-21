"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { LazyMirrorBars } from "@/components/charts/lazy";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { saveCostSplitAction } from "@/lib/actions/money";
import type { ActionResult } from "@/lib/core/action-result";
import { formatLKR } from "@/lib/core/format";
import { equalShares, FULL_BP, type MarginCost, type Share } from "@/lib/money/allocation";
import type { MarginPage } from "@/lib/money/queries";
import { cn } from "@/lib/utils";

const rs = (cents: number) => formatLKR(cents / 100);
const NETWORK: ActionResult = { ok: false, error: "Could not reach the server. Try again." };

/** Income & profit → each class's income less its direct and shared costs, with the rest unallocated. */
export function ClassMargins({ data, monthKey }: { data: MarginPage; monthKey: string }) {
  const { report } = data;
  const [editing, setEditing] = useState<MarginCost | null>(null);
  const shared = data.costs.filter((c) => !c.classId).sort((a, b) => b.amount - a.amount);
  const marginTotal = report.classes.reduce((n, c) => n + c.marginCents, 0);
  const share = (source: string) => {
    const bp = (data.splits[source] ?? []).reduce((n, s) => n + s.bp, 0);
    return bp === 0 ? "Not split" : bp === FULL_BP ? "Split" : `${(bp / 100).toFixed(2)}% split`;
  };

  return (
    <div className="space-y-5">
      {report.classes.length > 0 && (
        <div className="space-y-2">
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-[2px] bg-[var(--chart-2)]" /> Income
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-[2px] bg-[var(--chart-3)]" /> Direct and shared costs
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="bg-primary size-2 rounded-full" /> Margin
            </span>
          </p>
          <LazyMirrorBars
            classes
            height={240}
            data={report.classes.map((c) => ({
              key: c.classId,
              label: c.name.split(" · ").at(-1) ?? c.name,
              income: c.incomeCents / 100,
              costs: -(c.directCents + c.allocatedCents) / 100,
              profit: c.marginCents / 100,
              estimate: c.estimate,
            }))}
          />
        </div>
      )}

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Class</TableHead>
              <TableHead className="text-right">Income</TableHead>
              <TableHead className="text-right">Direct costs</TableHead>
              <TableHead className="text-right">Shared costs</TableHead>
              <TableHead className="text-right">Margin</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.classes.map((c) => (
              <TableRow key={c.classId}>
                <TableCell>
                  <p className="font-medium">{c.name}</p>
                  {(c.incomeMissing || c.estimate) && (
                    <p className="text-muted-foreground text-xs">
                      {[
                        c.incomeMissing && "income incomplete: no paid count or fee",
                        c.estimate && "includes estimated staff pay",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {c.incomeMissing && c.incomeCents === 0 ? "?" : rs(c.incomeCents)}
                </TableCell>
                <TableCell className="text-right tabular-nums">{rs(c.directCents)}</TableCell>
                <TableCell className="text-right tabular-nums">{rs(c.allocatedCents)}</TableCell>
                <TableCell
                  className={cn("text-right font-medium tabular-nums", c.marginCents < 0 && "text-destructive")}
                >
                  {rs(c.marginCents)}
                </TableCell>
              </TableRow>
            ))}
            <TableRow className="bg-muted/40">
              <TableCell>
                <p className="font-medium">Unallocated costs</p>
                <p className="text-muted-foreground text-xs">Shared costs no split covers yet</p>
              </TableCell>
              <TableCell />
              <TableCell />
              <TableCell />
              <TableCell className="text-right font-medium tabular-nums">−{rs(report.unallocatedCents)}</TableCell>
            </TableRow>
            <TableRow className="bg-muted/40">
              <TableCell className="font-medium">Profit</TableCell>
              <TableCell className="text-right tabular-nums">{rs(report.incomeCents)}</TableCell>
              <TableCell colSpan={2} className="text-muted-foreground text-right text-xs">
                margins {rs(marginTotal)} less unallocated {rs(report.unallocatedCents)}
              </TableCell>
              <TableCell
                className={cn("text-right font-semibold tabular-nums", report.profitCents < 0 && "text-destructive")}
              >
                {rs(report.profitCents)}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
      {data.missing > 0 && (
        <p className="text-muted-foreground text-xs">
          {data.missing} class{data.missing === 1 ? " has" : "es have"} no paid count or fee this month, so their income
          is left out.
        </p>
      )}

      {shared.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Shared costs</p>
          <ul className="divide-y rounded-xl border">
            {shared.map((c) => (
              <li key={c.source} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="block truncate">{c.label}</span>
                  <span className="text-muted-foreground text-xs">
                    {share(c.source)}
                    {c.estimate && " · estimate until payslips are made"}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="tabular-nums">{formatLKR(c.amount)}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setEditing(c)}
                  >
                    {data.splits[c.source] ? "Change split" : "Split"}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {editing && (
        <SplitDialog
          key={editing.source}
          cost={editing}
          monthKey={monthKey}
          classes={data.classes}
          current={data.splits[editing.source] ?? []}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function SplitDialog({
  cost,
  monthKey,
  classes,
  current,
  onClose,
}: {
  cost: MarginCost;
  monthKey: string;
  classes: { id: string; name: string }[];
  current: Share[];
  onClose: () => void;
}) {
  const router = useRouter();
  // Percent text per class; empty means no share.
  const [pct, setPct] = useState<Record<string, string>>(
    Object.fromEntries(current.map((s) => [s.classId, (s.bp / 100).toString()])),
  );
  const [saving, setSaving] = useState(false);
  const shares: Share[] = Object.entries(pct)
    .map(([classId, text]) => ({ classId, bp: Math.round(Number(text) * 100) }))
    .filter((s) => Number.isFinite(s.bp) && s.bp > 0);
  const total = shares.reduce((n, s) => n + s.bp, 0);

  const save = async (next: Share[]) => {
    setSaving(true);
    const result = await saveCostSplitAction({
      source: cost.source,
      month: monthKey,
      shares: next.map((s) => ({ class_id: s.classId, bp: s.bp })),
    }).catch(() => NETWORK);
    setSaving(false);
    if (!result.ok) return toast.error(result.error);
    toast.success(result.message);
    onClose();
    router.refresh();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Split {cost.label}</DialogTitle>
          <DialogDescription>
            {formatLKR(cost.amount)}. Whatever the shares leave stays unallocated. Saving keeps the old split in the
            history.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {classes.map((c) => {
            const on = c.id in pct;
            return (
              <div key={c.id} className="flex items-center gap-3">
                <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                  <Checkbox
                    checked={on}
                    onCheckedChange={(v) =>
                      setPct((p) => {
                        const next = { ...p };
                        if (v === true) next[c.id] = "";
                        else delete next[c.id];
                        return next;
                      })
                    }
                  />
                  <span className="truncate">{c.name}</span>
                </label>
                {on && (
                  <div className="flex items-center gap-1">
                    <Input
                      aria-label={`${c.name} share in percent`}
                      type="number"
                      inputMode="decimal"
                      min={0.01}
                      max={100}
                      step="0.01"
                      className="h-8 w-24 text-right text-base tabular-nums sm:text-sm"
                      value={pct[c.id]}
                      onChange={(e) => setPct((p) => ({ ...p, [c.id]: e.target.value }))}
                    />
                    <span className="text-muted-foreground text-sm">%</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <Badge variant={total > FULL_BP ? "destructive" : "secondary"}>{(total / 100).toFixed(2)}% shared</Badge>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={Object.keys(pct).length === 0}
            onClick={() =>
              setPct(Object.fromEntries(equalShares(Object.keys(pct)).map((s) => [s.classId, (s.bp / 100).toString()])))
            }
          >
            Split equally
          </Button>
        </div>
        <DialogFooter className="gap-2">
          {current.length > 0 && (
            <Button type="button" variant="ghost" disabled={saving} onClick={() => void save([])}>
              Clear the split
            </Button>
          )}
          <Button
            type="button"
            disabled={saving || shares.length === 0 || total > FULL_BP}
            onClick={() => void save(shares)}
          >
            {saving && <Loader2Icon className="animate-spin" />} Save split
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
