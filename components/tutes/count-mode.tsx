"use client";

import { useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { toast } from "sonner";
import { CountEntry } from "@/components/class-desk/count-entry";
import { NumberTick } from "@/components/class-desk/number-tick";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/animate-ui/components/radix/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/animate-ui/components/radix/drawer";
import { BookletEmblem } from "@/components/tutes/booklet-emblem";
import { Button } from "@/components/ui/button";
import { countTuteAction } from "@/lib/actions/tutes";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { tween } from "@/lib/motion";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import { countQueue } from "@/lib/tutes/desk";

const QUICK = [0, 50, 100, 150, 200];

/**
 * Count the shelf one booklet at a time: type the copies, Enter saves and moves on. Mount it fresh for each
 * opening (key it), so the queue is taken from the rows as they were when counting started.
 */
export function CountMode({
  open,
  onOpenChange,
  rows,
  coverUrls,
  startId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rows: TuteStockRow[];
  coverUrls: Record<string, string | null>;
  startId?: string;
  /** Called once when counting closes, with whether anything was saved (refresh then, not per booklet). */
  onDone: (saved: boolean) => void;
}) {
  const wide = useMediaQuery("(min-width: 768px)");
  const [queue] = useState(() => countQueue(rows, startId));
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const [counted, setCounted] = useState<Record<string, number>>({});

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) onDone(Object.keys(counted).length > 0);
  };
  const go = (step: number) => {
    setDir(step);
    setIndex((i) => Math.min(Math.max(i + step, 0), queue.length));
  };

  const title = "Count the shelf";
  const description = "Type the copies on the shelf. Enter saves and moves to the next booklet";
  const body = (
    <CountBody
      queue={queue}
      index={index}
      dir={dir}
      counted={counted}
      coverUrls={coverUrls}
      onGo={go}
      onCounted={(id, n) => setCounted((c) => ({ ...c, [id]: n }))}
      onClose={() => close(false)}
    />
  );

  if (wide) {
    return (
      <Dialog open={open} onOpenChange={close}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{description}</DialogDescription>
          {body}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={open} onOpenChange={close}>
      <DrawerContent className="h-[92dvh]">
        <div className="flex min-h-0 flex-1 flex-col px-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <DrawerTitle className="py-3 text-base font-medium">{title}</DrawerTitle>
          <DrawerDescription className="sr-only">{description}</DrawerDescription>
          {body}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

function CountBody({
  queue,
  index,
  dir,
  counted,
  coverUrls,
  onGo,
  onCounted,
  onClose,
}: {
  queue: TuteStockRow[];
  index: number;
  dir: number;
  counted: Record<string, number>;
  coverUrls: Record<string, string | null>;
  onGo: (step: number) => void;
  onCounted: (id: string, n: number) => void;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();
  const total = queue.length;
  const row = queue[index];
  const done = Object.keys(counted).length;

  // Arrows step through the queue, unless the arrow is moving the caret inside a typed number.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const t = e.target as HTMLInputElement;
    if (t.tagName === "INPUT" && t.value !== "") return;
    e.preventDefault();
    onGo(e.key === "ArrowRight" ? 1 : -1);
  };

  if (total === 0) {
    return <p className="text-muted-foreground py-8 text-center text-sm">No booklets in use to count</p>;
  }

  return (
    <div className="flex flex-col gap-4" onKeyDown={onKeyDown}>
      <div className="relative min-h-72 overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          {row ? (
            <motion.div
              key={row.tute_id}
              custom={dir}
              initial={reduce ? false : { opacity: 0, x: dir * 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, x: dir * -24 }}
              transition={tween("sheet")}
              className="flex flex-col items-center gap-4 pt-2"
            >
              <BookletEmblem name={row.name} code={row.code} coverUrl={coverUrls[row.tute_id] ?? null} size="lg" />
              <div className="grid gap-1 text-center">
                <p className="text-base font-medium text-balance">{row.name}</p>
                <p className="text-muted-foreground text-sm">
                  On shelf now{" "}
                  {row.status === "not_counted" && counted[row.tute_id] === undefined ? (
                    "not counted"
                  ) : (
                    <NumberTick value={counted[row.tute_id] ?? row.on_hand} className="text-foreground font-mono" />
                  )}
                </p>
              </div>
              <CountEntry
                key={row.tute_id}
                id={`count-${row.tute_id}`}
                label={`Copies of ${row.name} on the shelf`}
                hideLabel
                autoFocus
                initial={counted[row.tute_id] ?? (row.status === "not_counted" ? null : row.on_hand)}
                quick={QUICK}
                onSave={async (n) => {
                  const res = await countTuteAction({ tute_id: row.tute_id, counted: n, note: "" }).catch(() => null);
                  if (!res?.ok) {
                    toast.error(res ? res.error : "Could not save. Check the connection and try again");
                    return false;
                  }
                  onCounted(row.tute_id, n);
                  return true;
                }}
                onNext={() => onGo(1)}
                className="w-full max-w-72"
              />
            </motion.div>
          ) : (
            <motion.div
              key="done"
              initial={reduce ? false : { opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              transition={tween("sheet")}
              className="flex flex-col items-center gap-3 pt-16 text-center"
            >
              <CheckIcon className="text-success size-6" aria-hidden />
              <p className="text-base font-medium">
                Counted {done} of {total}
              </p>
              <Button onClick={onClose}>Close</Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="grid gap-2">
        <div className="bg-muted h-1 overflow-hidden rounded-full">
          <motion.div
            className="bg-primary h-full origin-left rounded-full"
            initial={false}
            animate={{ scaleX: Math.min(index, total) / total }}
            transition={tween("move")}
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" disabled={index === 0} onClick={() => onGo(-1)}>
            <ChevronLeftIcon /> Back
          </Button>
          <span className="text-muted-foreground font-mono text-xs tabular-nums">
            {Math.min(index + 1, total)} of {total}
          </span>
          <Button variant="ghost" size="sm" disabled={index >= total} onClick={() => onGo(1)}>
            Skip <ChevronRightIcon />
          </Button>
        </div>
      </div>
    </div>
  );
}
