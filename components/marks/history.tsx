"use client";

import { useEffect, useState } from "react";
import { Timeline } from "@/components/aceternity/timeline";
import { Spinner } from "@/components/ui/spinner";
import { entryText, nameIn, shortPart, type People } from "@/components/marks/parts";
import { getHistoryAction, type MarkChange } from "@/lib/actions/marks";
import { formatDateTime } from "@/lib/core/format";
import type { Part } from "@/lib/marks/types";

/** Every change of a student's marks, newest first. Read when it is opened. */
export function MarkHistory({ sheetId, parts, people }: { sheetId: string | null; parts: Part[]; people: People }) {
  const [changes, setChanges] = useState<MarkChange[] | string | null>(null);
  useEffect(() => {
    if (!sheetId) return;
    let here = true;
    void getHistoryAction(sheetId)
      .catch(() => ({ ok: false as const, error: "There is no connection" }))
      .then((res) => here && setChanges(res.ok ? (res.data ?? []) : res.error));
    return () => void (here = false);
  }, [sheetId]);

  if (!sheetId) return <p className="text-muted-foreground text-sm">Nothing is marked yet</p>;
  if (changes === null) return <Spinner />;
  if (typeof changes === "string") return <p className="text-muted-foreground text-sm">{changes}</p>;
  if (!changes.length) return <p className="text-muted-foreground text-sm">Nothing is marked yet</p>;
  return (
    <Timeline
      items={changes.map((c) => {
        const part = parts.find((p) => p.id === c.partId);
        return {
          key: c.id,
          title: (
            <>
              {part ? shortPart(part) : "Paper"}{" "}
              <span className="text-muted-foreground font-mono tabular-nums">{entryText(c.from)}</span> to{" "}
              <span className="font-mono tabular-nums">{entryText(c.to)}</span>
            </>
          ),
          detail: `${nameIn(people, c.by) ?? "A member"}, ${formatDateTime(c.at)}`,
        };
      })}
    />
  );
}
