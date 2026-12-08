"use client";

import type { ReactNode } from "react";
import { ArrowRightIcon, CalendarRangeIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { monthLabel } from "@/lib/core/month";
import type { FeeClassItem } from "@/lib/fees/queries";

export type FeeNav = { batch?: string; classId?: string | null; prev?: string | null; curr?: string | null };

/** One line: the class (grouped by batch), the two months compared, then the page's actions. */
export function FeeHeader({
  batches,
  classes,
  selectedClassId,
  prevMonth,
  currMonth,
  navigate,
  actions,
}: {
  batches: { id: string; name: string; isActive: boolean }[];
  classes: FeeClassItem[];
  selectedClassId: string | null;
  prevMonth: string | null;
  currMonth: string | null;
  navigate: (params: FeeNav) => void;
  /** Upload month and the More menu, at the end of the line. */
  actions: ReactNode;
}) {
  const selectedClass = classes.find((c) => c.id === selectedClassId) ?? null;
  const months = selectedClass?.months ?? [];
  const groups = batches
    .map((b) => ({ batch: b, classes: classes.filter((c) => c.batchId === b.id) }))
    .filter((g) => g.classes.length > 0);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={selectedClassId ?? ""}
        disabled={classes.length === 0}
        onValueChange={(cid) => {
          const c = classes.find((x) => x.id === cid);
          navigate({ batch: c?.batchId, classId: cid, prev: null, curr: null });
        }}
      >
        <SelectTrigger className="w-full sm:w-64" aria-label="Class">
          <SelectValue placeholder={classes.length === 0 ? "No classes yet" : "Choose a class"} />
        </SelectTrigger>
        <SelectContent>
          {groups.map((g) => (
            <SelectGroup key={g.batch.id}>
              <SelectLabel>{g.batch.name}</SelectLabel>
              {g.classes.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>

      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" disabled={months.length === 0} aria-label="Months compared">
            <CalendarRangeIcon />
            {prevMonth ? monthLabel(prevMonth, "short") : "Last month"}
            <ArrowRightIcon className="text-muted-foreground" aria-hidden />
            {currMonth ? monthLabel(currMonth, "short") : "This month"}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="grid w-72 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="fee-prev">Paid last month</Label>
            <Select value={prevMonth ?? ""} onValueChange={(m) => navigate({ prev: m })}>
              <SelectTrigger id="fee-prev" className="w-full">
                <SelectValue placeholder="Choose a month" />
              </SelectTrigger>
              <SelectContent>
                {months.map((m) => (
                  <SelectItem key={m.month} value={m.month} disabled={Boolean(currMonth && m.month >= currMonth)}>
                    {monthLabel(m.month)} ({m.uniqueStudentCount})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="fee-curr">Checking who paid in</Label>
            <Select
              value={currMonth ?? ""}
              onValueChange={(m) => navigate({ curr: m, prev: prevMonth && prevMonth < m ? prevMonth : null })}
            >
              <SelectTrigger id="fee-curr" className="w-full">
                <SelectValue placeholder="Choose a month" />
              </SelectTrigger>
              <SelectContent>
                {months.map((m) => (
                  <SelectItem key={m.month} value={m.month}>
                    {monthLabel(m.month)} ({m.uniqueStudentCount})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </PopoverContent>
      </Popover>

      <div className="ml-auto flex items-center gap-2">{actions}</div>
    </div>
  );
}
