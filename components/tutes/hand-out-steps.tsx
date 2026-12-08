"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeftIcon, ChevronRightIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import CountUp from "@/components/reactbits/count-up";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { Stamp } from "@/components/fx/stamp";
import { hallRemaining } from "@/lib/tutes/helpers";
import { BookletEmblem } from "@/components/tutes/booklet-emblem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { handOutTutesAction } from "@/lib/actions/tutes";
import { monthLabel } from "@/lib/core/month";
import { DURATION, tween } from "@/lib/motion";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import { handOutItems, savedSome, stockAfterHandOut } from "@/lib/tutes/desk";
import { cn } from "@/lib/utils";

type Step = "class" | "tutes" | "check" | "done";
const ORDER: Step[] = ["class", "tutes", "check", "done"];

/** Give one class its copies: pick the class, check the copies, confirm against the shelf. */
export function HandOutSteps({
  open,
  onOpenChange,
  rows,
  coverUrls,
  month,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rows: TuteStockRow[];
  coverUrls: Record<string, string | null>;
  month: string;
  /** Called once when the sheet closes, with whether anything was handed out. */
  onDone: (saved: boolean) => void;
}) {
  const reduce = useReducedMotion();
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState<Step>("class");
  const [dir, setDir] = useState(1);
  const [classId, setClassId] = useState<string | null>(null);
  const [qty, setQty] = useState<Record<string, string>>({});

  const classes = useMemo(() => {
    const map = new Map<string, { id: string; name: string; batch: string; left: number }>();
    for (const r of rows) {
      for (const c of r.classes) {
        const cur = map.get(c.id) ?? { id: c.id, name: c.name, batch: c.batch ?? "", left: 0 };
        cur.left += hallRemaining(c);
        map.set(c.id, cur);
      }
    }
    return [...map.values()].sort((a, b) => a.batch.localeCompare(b.batch) || a.name.localeCompare(b.name));
  }, [rows]);

  const tutes = rows.flatMap((r) => {
    const c = r.classes.find((x) => x.id === classId);
    return c ? [{ row: r, left: hallRemaining(c) }] : [];
  });
  const { items, invalid } = handOutItems(
    qty,
    tutes.map((t) => t.row.tute_id),
  );
  const after = stockAfterHandOut(rows, items);
  const anyShort = after.some((a) => a.short);
  const byId = new Map(rows.map((r) => [r.tute_id, r]));
  const className = classes.find((c) => c.id === classId)?.name ?? "";

  const goTo = (next: Step) => {
    setDir(ORDER.indexOf(next) >= ORDER.indexOf(step) ? 1 : -1);
    setStep(next);
  };
  const pickClass = (id: string) => {
    setClassId(id);
    setQty(
      Object.fromEntries(
        rows.flatMap((r) => {
          const c = r.classes.find((x) => x.id === id);
          return c ? [[r.tute_id, String(hallRemaining(c))]] : [];
        }),
      ),
    );
    goTo("tutes");
  };
  const confirm = () =>
    startTransition(async () => {
      if (!classId) return;
      const res = await handOutTutesAction({ class_id: classId, month, items }).catch(() => null);
      if (!res?.ok) {
        toast.error(res ? res.error : "Could not save. Check the connection and try again");
        // Part of the list is saved: close and reload rather than offer a retry that gives those twice.
        if (res && savedSome(res.error)) {
          onOpenChange(false);
          onDone(true);
        }
        return;
      }
      goTo("done");
    });
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) onDone(step === "done");
  };

  const slide = {
    initial: reduce ? false : { opacity: 0, x: dir * 24 },
    animate: { opacity: 1, x: 0 },
    exit: reduce ? { opacity: 0 } : { opacity: 0, x: dir * -24 },
    transition: tween("sheet"),
  } as const;

  return (
    <StepSheet
      open={open}
      onOpenChange={close}
      title="Hand out to a class"
      description={`Pick a class, check the copies for ${monthLabel(month)}, then confirm`}
    >
      <div className="text-muted-foreground mb-3 flex gap-4 text-sm">
        {(["class", "tutes", "check"] as const).map((s, i) => (
          <span key={s} className={cn(step === s && "text-foreground")}>
            {i + 1} {s === "class" ? "Class" : s === "tutes" ? "Tutes" : "Check"}
          </span>
        ))}
      </div>
      <div className="relative min-h-64 overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          {step === "class" && (
            <motion.div key="class" {...slide}>
              {classes.length === 0 ? (
                <div className="grid justify-items-center gap-3 py-8 text-center">
                  <p className="text-muted-foreground text-sm">
                    No tutes are planned for a class in {monthLabel(month)}
                  </p>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/admin/class-ops?tab=plan&month=${month}`}>Plan tutes on Classes</Link>
                  </Button>
                </div>
              ) : (
                <ul className="grid gap-1">
                  {classes.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => pickClass(c.id)}
                        className="hover:bg-muted focus-visible:ring-ring/50 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors outline-none focus-visible:ring-[3px]"
                      >
                        <span className="min-w-0 flex-1 truncate">{c.name}</span>
                        <span className="text-muted-foreground font-mono text-xs tabular-nums">{c.left} to give</span>
                        <ChevronRightIcon className="text-muted-foreground size-4" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </motion.div>
          )}

          {step === "tutes" && (
            <motion.div key="tutes" {...slide} className="grid gap-3">
              <ul className="grid gap-2">
                {tutes.map(({ row, left }) => (
                  <li key={row.tute_id} className="flex items-center gap-3">
                    <BookletEmblem
                      name={row.name}
                      code={row.code}
                      coverUrl={coverUrls[row.tute_id] ?? null}
                      className="h-10 w-8 text-[8px]"
                    />
                    <label htmlFor={`give-${row.tute_id}`} className="min-w-0 flex-1 text-sm">
                      <span className="block truncate">{row.name}</span>
                      <span className="text-muted-foreground font-mono text-xs tabular-nums">{left} still to give</span>
                    </label>
                    <Input
                      id={`give-${row.tute_id}`}
                      inputMode="numeric"
                      value={qty[row.tute_id] ?? ""}
                      onChange={(e) => setQty((q) => ({ ...q, [row.tute_id]: e.target.value }))}
                      placeholder="0"
                      aria-invalid={invalid.includes(row.tute_id) || undefined}
                      className="h-9 w-20 text-right font-mono tabular-nums"
                    />
                  </li>
                ))}
              </ul>
              {invalid.length > 0 && <p className="text-destructive text-sm">Type copies as a whole number</p>}
              <div className="flex justify-between gap-2">
                <Button variant="ghost" onClick={() => goTo("class")}>
                  <ChevronLeftIcon /> Class
                </Button>
                <Button onClick={() => goTo("check")} disabled={items.length === 0 || invalid.length > 0}>
                  Check <ChevronRightIcon />
                </Button>
              </div>
            </motion.div>
          )}

          {step === "check" && (
            <motion.div key="check" {...slide} className="grid gap-3">
              <p className="text-sm">
                {className} gets {items.reduce((n, i) => n + i.qty, 0)} copies
              </p>
              <ul className="divide-y rounded-lg border">
                {after.map((a) => {
                  const r = byId.get(a.tute_id);
                  const given = items.find((i) => i.tute_id === a.tute_id)?.qty ?? 0;
                  return (
                    <li key={a.tute_id} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0 flex-1 truncate">{r?.name}</span>
                      <span className="font-mono tabular-nums">{given}</span>
                      <span
                        className={cn(
                          "w-28 text-right font-mono text-xs tabular-nums",
                          a.short ? "text-destructive" : "text-muted-foreground",
                        )}
                      >
                        {a.short ? `Short by ${-a.left}` : `${a.left} left`}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {anyShort && (
                <p className="text-destructive text-sm">Lower the copies that are short, or count the shelf first</p>
              )}
              <div className="flex justify-between gap-2">
                <Button variant="ghost" onClick={() => goTo("tutes")} disabled={pending}>
                  <ChevronLeftIcon /> Tutes
                </Button>
                <Button onClick={confirm} disabled={anyShort || items.length === 0 || pending}>
                  {pending && <Loader2Icon className="animate-spin" />} Confirm hand out
                </Button>
              </div>
            </motion.div>
          )}

          {step === "done" && (
            <motion.div key="done" {...slide} className="flex flex-col items-center gap-4 pt-6 text-center">
              <Stamp label="Handed out" sub={className} />
              <ul className="grid gap-1 text-sm">
                {after.map((a) => (
                  <li key={a.tute_id} className="text-muted-foreground">
                    {byId.get(a.tute_id)?.name}:{" "}
                    <CountUp
                      from={byId.get(a.tute_id)?.on_hand ?? a.left}
                      to={a.left}
                      duration={reduce ? 0 : DURATION.number}
                      className="text-foreground font-mono tabular-nums"
                    />{" "}
                    left
                  </li>
                ))}
              </ul>
              <Button onClick={() => close(false)}>Close</Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </StepSheet>
  );
}
