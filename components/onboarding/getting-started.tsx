"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckIcon, ChevronDownIcon, CompassIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { OPEN_GUIDE_EVENT } from "./welcome-guide";

export type SetupStep = { key: string; label: string; hint: string; href: string; done: boolean };

const hiddenKey = (userId: string) => `getting-started-hidden:${userId}`;

/** Dashboard checklist for new members; it ticks itself off and disappears when everything is done. */
export function GettingStarted({ userId, steps }: { userId: string; steps: SetupStep[] }) {
  const [hidden, setHidden] = useState(true);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from this device
      setHidden(window.localStorage.getItem(hiddenKey(userId)) === "1");
    } catch {
      setHidden(false);
    }
  }, [userId]);

  const done = steps.filter((s) => s.done).length;
  if (hidden || done === steps.length) return null;

  const hide = () => {
    setHidden(true);
    try {
      window.localStorage.setItem(hiddenKey(userId), "1");
    } catch {
      // ignore
    }
  };

  return (
    <section className="bg-card rounded-xl border">
      <div className="flex items-center gap-3 px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="focus-visible:ring-ring/50 flex min-w-0 flex-1 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2"
        >
          <span className="text-sm font-medium">Getting started</span>
          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
            {done} of {steps.length} done
          </span>
          <Progress
            value={(done / steps.length) * 100}
            aria-label={`${done} of ${steps.length} done`}
            className="bg-muted h-1 max-w-40 flex-1"
          />
          <ChevronDownIcon
            className={cn("text-muted-foreground ml-auto size-4 shrink-0 transition-transform", open && "rotate-180")}
          />
        </button>
        <Button variant="ghost" size="icon" className="-mr-2 size-8 shrink-0" aria-label="Hide this list" onClick={hide}>
          <XIcon />
        </Button>
      </div>
      {open && (
        <div className="space-y-3 border-t px-4 py-3">
          <ul className="grid gap-2 sm:grid-cols-2">
            {steps.map((s) => (
              <li key={s.key}>
                <Link
                  href={s.href}
                  className={cn(
                    "hover:bg-muted/60 flex items-center gap-3 rounded-lg border p-2.5 transition-colors",
                    s.done && "opacity-60",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full border",
                      s.done ? "bg-success border-success text-white" : "border-border",
                    )}
                  >
                    {s.done && <CheckIcon className="size-3" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0">
                    <span className={cn("block text-sm font-medium", s.done && "line-through")}>{s.label}</span>
                    <span className="text-muted-foreground block truncate text-xs">{s.hint}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Button variant="outline" size="sm" onClick={() => window.dispatchEvent(new Event(OPEN_GUIDE_EVENT))}>
            <CompassIcon /> Open the quick guide
          </Button>
        </div>
      )}
    </section>
  );
}
