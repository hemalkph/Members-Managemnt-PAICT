"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Popover } from "radix-ui";
import { monthLabel, shiftMonth } from "@/lib/core/month";
import "./kit.css";

const SAID = { none: "no sheet", packing: "packing now", posted: "posted" } as const;

/** The month before, this one, the next one. Tapping the month lays out the whole year. */
export function MonthNav({ month, to, stateOf }: { month: string; to: (month: string) => string; stateOf?: (month: string) => keyof typeof SAID }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(Number(month.slice(0, 4)));
  return (
    <span className="pk-month">
      <Link href={to(shiftMonth(month, -1))} aria-label={monthLabel(shiftMonth(month, -1))}>
        <ChevronLeftIcon className="size-4" />
      </Link>
      <Popover.Root
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          setYear(Number(month.slice(0, 4)));
        }}
      >
        <Popover.Trigger>{monthLabel(month)}</Popover.Trigger>
        <Popover.Portal>
          <Popover.Content className="pk-menu pk-year" sideOffset={8} collisionPadding={12}>
            <p>
              <button type="button" aria-label="Year before" onClick={() => setYear(year - 1)}>
                <ChevronLeftIcon className="size-4" />
              </button>
              <b className="ps-n">{year}</b>
              <button type="button" aria-label="Year after" onClick={() => setYear(year + 1)}>
                <ChevronRightIcon className="size-4" />
              </button>
            </p>
            <ul>
              {Array.from({ length: 12 }, (_, i) => {
                const m = `${year}-${String(i + 1).padStart(2, "0")}`;
                const state = stateOf?.(m);
                return (
                  <li key={m}>
                    <Link
                      href={to(m)}
                      data-state={state}
                      aria-current={m === month ? "true" : undefined}
                      aria-label={state ? `${monthLabel(m)}, ${SAID[state]}` : monthLabel(m)}
                      onClick={() => setOpen(false)}
                    >
                      <span aria-hidden>
                        <i />
                        <i />
                        <i />
                      </span>
                      {monthLabel(m, "short").split(" ")[0]}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <Link href={to(shiftMonth(month, 1))} aria-label={monthLabel(shiftMonth(month, 1))}>
        <ChevronRightIcon className="size-4" />
      </Link>
    </span>
  );
}
