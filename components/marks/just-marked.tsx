"use client";

import AnimatedList from "@/components/reactbits/animated-list";
import { StatusMark } from "@/components/reactbits/status-mark";
import { signOf } from "@/components/marks/mark-box";
import { EntryText, shortPart } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { entryOf, type SheetRow } from "@/lib/marks/types";

/** The finished pile beside the desk. A press opens a paper again. */
export function JustMarked({ desk, rows, onOpen }: { desk: Desk; rows: SheetRow[]; onOpen: (studentId: string) => void }) {
  return (
    <section aria-label="Just marked" className="grid content-start gap-3">
      <h2 className="text-sm font-medium">Just marked</h2>
      {!rows.length && <p className="text-muted-foreground text-sm">Papers you finish show here</p>}
      <AnimatedList
        items={rows.map((r) => ({
          key: r.student.id,
          node: (
            <button
              type="button"
              onClick={() => onOpen(r.student.id)}
              className="bg-card hover:bg-muted/50 focus-visible:ring-ring/50 grid w-full gap-1 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors outline-none focus-visible:ring-[3px]"
            >
              <span className="truncate">{r.student.name}</span>
              <span className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
                {desk.config.parts.map((p) => {
                  const entry = entryOf(r, p.id);
                  return (
                    <span key={p.id} className="inline-flex items-center gap-1.5">
                      {shortPart(p)} <EntryText entry={entry} />
                      {entry.status !== "waiting" && <StatusMark sign={signOf(entry, desk.stateOf(r.student.id, p.id))} />}
                    </span>
                  );
                })}
              </span>
            </button>
          ),
        }))}
      />
    </section>
  );
}
