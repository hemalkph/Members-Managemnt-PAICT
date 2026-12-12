"use client";

import { useState } from "react";
import { toast } from "sonner";
import { StripedPattern } from "@/components/magicui/striped-pattern";
import { shortPart } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { Input } from "@/components/ui/input";
import { setCountAction } from "@/lib/actions/marks";
import type { Centre } from "@/lib/marks/details-queries";
import { countGap } from "@/lib/marks/team";
import type { Part } from "@/lib/marks/types";

/** Papers that arrived against papers marked, so a lost one shows before the exam is locked. */
export function PaperCount({ desk, centres }: { desk: Desk; centres: Centre[] }) {
  const { config, rows, counts, me } = desk;
  const gaps = countGap(rows, counts);
  const used = centres.filter((c) => rows.some((r) => r.centreId === c.id) || counts.some((x) => x.centreId === c.id));
  const nowhere = rows.filter((r) => !r.centreId).length;
  return (
    <section aria-label="Paper count" className="bg-card rounded-xl border">
      <header className="border-b px-4 py-3">
        <h2 className="text-sm font-medium">Paper count</h2>
        <p className="text-muted-foreground text-xs">{me.operator && desk.open ? "Type how many papers arrived from each hall" : "Papers that arrived from each hall"}</p>
      </header>
      {!used.length && <p className="text-muted-foreground px-4 py-6 text-sm">No student has a hall yet</p>}
      <ul className="divide-y">
        {used.map((c) => (
          <li key={c.id} className="grid gap-3 px-4 py-3">
            <h3 className="text-sm">{c.name}</h3>
            {config.parts.map((p) => {
              const gap = gaps.find((g) => g.centreId === c.id && g.partId === p.id);
              return <CountRow key={p.id} desk={desk} centre={c} part={p} received={gap?.received ?? null} marked={gap?.marked ?? 0} gap={gap?.gap ?? 0} />;
            })}
          </li>
        ))}
      </ul>
      {nowhere > 0 && (
        <p className="text-muted-foreground border-t px-4 py-3 text-xs">
          {nowhere} {nowhere === 1 ? "student has" : "students have"} no hall, so they are not counted here
        </p>
      )}
    </section>
  );
}

function CountRow({
  desk,
  centre,
  part,
  received,
  marked,
  gap,
}: {
  desk: Desk;
  centre: Centre;
  part: Part;
  received: number | null;
  marked: number;
  gap: number;
}) {
  const [text, setText] = useState<string | null>(null);
  const save = async () => {
    if (text === null) return;
    const value = text.trim() ? Number(text) : null;
    if (value === received) return setText(null);
    if (value !== null && !(Number.isInteger(value) && value >= 0)) return void toast.error("Type a whole number");
    const res = await setCountAction({ examId: desk.examId, centreId: centre.id, partId: part.id, received: value }).catch(() => ({
      ok: false as const,
      error: "There is no connection. Try again.",
    }));
    if (!res.ok) return void toast.error(res.error);
    await desk.refresh();
    setText(null);
  };
  const name = shortPart(part);
  return (
    <div className="grid grid-cols-[3.5rem_4.5rem_minmax(0,1fr)] items-center gap-3 text-sm">
      <span className="text-muted-foreground truncate">{name}</span>
      {desk.me.operator && desk.open ? (
        <Input
          inputMode="numeric"
          aria-label={`${name} papers received from ${centre.name}`}
          value={text ?? received ?? ""}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setText(null);
          }}
          className="h-11 text-right font-mono text-base tabular-nums md:h-8 md:text-sm"
        />
      ) : (
        <span className="text-right font-mono tabular-nums">{received ?? ""}</span>
      )}
      {received === null ? (
        <span className="text-muted-foreground text-xs">Not counted yet</span>
      ) : (
        <span className="grid gap-1">
          <span className="bg-muted text-muted-foreground/60 relative h-2 overflow-hidden rounded-full">
            {gap > 0 && <StripedPattern />}
            <span className="bg-primary absolute inset-y-0 left-0 rounded-full" style={{ width: `${received ? Math.min(100, (marked / received) * 100) : 0}%` }} />
          </span>
          <span className="text-xs">
            {gap === 0 ? "All marked" : gap > 0 ? `${marked} marked, ${gap} left` : `${marked} marked, ${-gap} more than received`}
          </span>
        </span>
      )}
    </div>
  );
}
