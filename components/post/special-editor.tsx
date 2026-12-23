"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { TuteQtyList, type PickedTute, type PostTute } from "@/components/post/tute-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { removePostOneOffAction, savePostChoicesAction, savePostDraftRowAction } from "@/lib/actions/post";
import type { PostChoicesInput } from "@/lib/core/validation";
import { monthLabel } from "@/lib/core/month";
import { adjustedChoices } from "@/lib/post/contents";
import type { PostCardSummary, PostDraftRow } from "@/lib/post/queries";

type Mode = "class" | "adjust" | "only";

/** What goes in one parcel: the class set, adjusted, or only the books chosen here. */
export function SpecialEditor({
  row,
  card,
  month,
  tutes,
  onClose,
  onSaved,
  canRemove = false,
}: {
  row: PostDraftRow;
  card: PostCardSummary | undefined;
  month: string;
  tutes: PostTute[];
  onClose: () => void;
  onSaved: () => void;
  /** Lets a one-off parcel be taken back out of the open draft. */
  canRemove?: boolean;
}) {
  const cm = row.content_month ?? month;
  const base = cm === month ? (card?.base ?? []) : [];
  const of = (action: string) => row.choices.filter((c) => c.action === action);
  const [mode, setMode] = useState<Mode>(of("only").length ? "only" : row.choices.length ? "adjust" : "class");
  const [onlyMonth, setOnlyMonth] = useState(of("only")[0]?.month ?? cm);
  const [only, setOnly] = useState<PickedTute[]>(of("only").map((c) => ({ tute_id: c.tute_id, qty: c.qty ?? 1 })));
  const [removed, setRemoved] = useState<string[]>(of("exclude").map((c) => c.tute_id));
  const [finals, setFinals] = useState<Record<string, number>>(Object.fromEntries(of("final").map((c) => [c.tute_id, c.qty ?? 1])));
  const [added, setAdded] = useState<PickedTute[]>(of("add").map((c) => ({ tute_id: c.tute_id, qty: c.qty ?? 1 })));
  const [sets, setSets] = useState(row.sets);
  const [pending, startTransition] = useTransition();

  const items = (): PostChoicesInput["items"] => {
    const adds = added.map((t) => ({ action: "add" as const, tute_id: t.tute_id, qty: t.qty }));
    if (mode === "class") return [];
    if (mode === "only") return [...only.map((t) => ({ action: "only" as const, tute_id: t.tute_id, month: onlyMonth, qty: t.qty })), ...adds];
    return [
      // Another month's set is not listed here, so choices made for it are kept as they are.
      ...adjustedChoices(cm === month ? base : null, sets, removed, finals),
      ...adds,
    ];
  };

  const save = () =>
    startTransition(async () => {
      const list = items();
      if (mode === "only" && only.length === 0) return void toast.error("Choose at least one book for Send only.");
      const res = await savePostChoicesAction({ row_id: row.id, items: list });
      if (!res.ok) return void toast.error(res.error);
      if (sets !== row.sets) {
        const r2 = await savePostDraftRowAction({ id: row.id, values: { sets } });
        if (!r2.ok) return void toast.error(r2.error);
      }
      toast.success(list.length > 0 || sets > 1 ? "Contents saved. This student is now under Specials" : "Back to the class set");
      onSaved();
      onClose();
    });

  const remove = () =>
    startTransition(async () => {
      const res = await removePostOneOffAction({ row_id: row.id });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      onSaved();
      onClose();
    });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>What goes in {row.display_name}&apos;s parcel</DialogTitle>
          <DialogDescription>
            {card?.name} · {row.source.description || "no reference"} · {monthLabel(cm)} tutes
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={mode}
            onValueChange={(v) => v && setMode(v as Mode)}
            className="w-full"
          >
            <ToggleGroupItem value="class" className="flex-1">
              Class set
            </ToggleGroupItem>
            <ToggleGroupItem value="adjust" className="flex-1">
              Adjust
            </ToggleGroupItem>
            <ToggleGroupItem value="only" className="flex-1">
              Send only
            </ToggleGroupItem>
          </ToggleGroup>

          {mode !== "only" && (
            <section className="space-y-2">
              <Label>{cm === month ? "Standard set" : `Class set for ${monthLabel(cm)}`}</Label>
              {base.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  {cm === month ? "This card has no set for the month." : "Comes from the class schedule for that month."}
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {base.map((t) => {
                    const out = removed.includes(t.tute_id);
                    return (
                      <li key={t.tute_id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                        {mode === "adjust" && (
                          <Checkbox
                            checked={!out}
                            aria-label={`Send ${t.name}`}
                            onCheckedChange={(v) => setRemoved(v ? removed.filter((x) => x !== t.tute_id) : [...removed, t.tute_id])}
                          />
                        )}
                        <span className={out ? "text-muted-foreground min-w-0 flex-1 truncate line-through" : "min-w-0 flex-1 truncate"}>
                          {t.name}
                        </span>
                        {mode === "adjust" && !out ? (
                          <Input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={10}
                            aria-label={`Final copies of ${t.name}`}
                            className="h-9 w-16 text-center tabular-nums"
                            value={finals[t.tute_id] ?? t.qty * sets}
                            onChange={(e) => {
                              const qty = Math.min(10, Math.max(1, Number(e.target.value) || 1));
                              const next = { ...finals };
                              if (qty === t.qty * sets) delete next[t.tute_id];
                              else next[t.tute_id] = qty;
                              setFinals(next);
                            }}
                          />
                        ) : (
                          <span className="text-muted-foreground tabular-nums">×{t.qty * sets}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {mode === "only" && (
            <section className="space-y-2">
              <div className="flex items-end justify-between gap-3">
                <Label htmlFor="only-month">Send only these books</Label>
                <Input
                  id="only-month"
                  type="month"
                  className="h-9 w-40"
                  value={onlyMonth}
                  onChange={(e) => e.target.value && setOnlyMonth(e.target.value)}
                  aria-label="Content month"
                />
              </div>
              <TuteQtyList items={only} tutes={tutes} onChange={setOnly} disabled={pending} empty="Choose the books to send." />
            </section>
          )}

          {mode !== "class" && (
            <section className="space-y-2">
              <Label>Also add</Label>
              <TuteQtyList items={added} tutes={tutes} onChange={setAdded} disabled={pending} empty="Nothing extra." />
              {row.new_student && (mode === "only" || added.length > 0) && (card?.extras.length ?? 0) > 0 && (
                <p className="text-muted-foreground text-sm">These replace the card&apos;s new-student extras for this student.</p>
              )}
            </section>
          )}

          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="sets">Sets per parcel</Label>
            <Input
              id="sets"
              type="number"
              inputMode="numeric"
              min={1}
              max={10}
              className="h-9 w-20 text-center tabular-nums"
              value={sets}
              onChange={(e) => setSets(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
            />
          </div>
          {mode === "class" && row.choices.length > 0 && (
            <p className="text-muted-foreground text-sm">
              Saving clears {row.choices.length} individual choice{row.choices.length === 1 ? "" : "s"} and sends the class
              set again.
            </p>
          )}
        </div>

        <DialogFooter>
          {canRemove && row.source.one_off && (
            <Button type="button" variant="ghost" className="text-destructive sm:mr-auto" onClick={remove} disabled={pending}>
              Remove parcel
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={save} disabled={pending}>
            Save contents
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
