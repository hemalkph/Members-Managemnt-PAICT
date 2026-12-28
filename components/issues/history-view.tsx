"use client";

import { useEffect, useState } from "react";
import { formatDay } from "@/lib/core/format";
import { dateInColombo } from "@/lib/core/month";
import { didWhat } from "@/lib/issues/rules";
import type { HistoryEntry, IssuesSetup } from "@/lib/issues/types";
import { cn } from "@/lib/utils";
import type { IssuesApi } from "./api";
import { wordsOf } from "./new-issue";
import { when } from "./ticket-panel";
import { Btn, Face, FOCUS, Toggle } from "./ui";

const PAGE = 60; // the same as HISTORY_PAGE in lib/issues/queries.ts

/** Everything people did, newest first. */
export function HistoryView({
  api,
  setup,
  me,
  today,
  steps,
  onOpen,
}: {
  api: IssuesApi;
  setup: IssuesSetup;
  me: string;
  today: string;
  steps: number;
  onOpen: (id: string) => void;
}) {
  const [person, setPerson] = useState<string | null>(null);
  const [rows, setRows] = useState<HistoryEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    void api.history(person, 0).then((got) => {
      if (stale) return;
      setFailed(!got);
      setRows(got ?? []);
      setMore(got?.length === PAGE);
    });
    return () => {
      stale = true;
    };
  }, [api, person, steps]);

  const days = new Map<string, HistoryEntry[]>();
  for (const e of rows ?? []) {
    const day = e.at ? dateInColombo(e.at) : "";
    days.set(day, [...(days.get(day) ?? []), e]);
  }
  const label = (day: string) => (!day ? "Solved in the Excel sheet, no date" : day === today ? "Today" : formatDay(day));

  return (
    <div className="grid max-w-3xl gap-4">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Whose work">
        <Toggle on={person === null} onClick={() => setPerson(null)}>
          Everyone
        </Toggle>
        {setup.team.map((t) => (
          <Toggle key={t.id} on={person === t.id} onClick={() => setPerson(t.id)}>
            <Face name={t.name} /> {t.id === me ? "Me" : t.name.split(" ")[0]}
          </Toggle>
        ))}
      </div>
      {failed && <p className="text-muted-foreground">No connection. Choose a name to try again</p>}
      {rows && !failed && !rows.length && <p className="text-muted-foreground">Nothing yet</p>}
      {[...days].map(([day, entries]) => (
        <section key={day || "sheet"}>
          <h2 className="mb-1.5 text-sm font-medium">{label(day)}</h2>
          <ol className="bg-card divide-y rounded-xl border">
            {entries.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => onOpen(e.issue_id)} className={cn("hover:bg-accent flex w-full items-start gap-2 rounded-xl px-3 py-2 text-left", FOCUS)}>
                  <Face name={e.author_name} className="mt-px" />
                  <span className="min-w-0 flex-1">
                    <span className="block">
                      {e.author === me ? "You" : e.author_name}{" "}
                      {didWhat({ kind: e.kind, by: e.author_name, to: e.to_name, field: e.field, old: e.old_value, new: e.new_value, until: e.until, tutes: e.tutes })}
                    </span>
                    <span className="text-muted-foreground block truncate">
                      <span className="tabular-nums">{e.issue.ticket}</span> {e.issue.student_name}, {e.body || wordsOf(e.issue)}
                    </span>
                  </span>
                  {e.at && !e.from_sheet && (
                    <time dateTime={e.at} className="text-muted-foreground shrink-0 text-xs tabular-nums">
                      {when(e.at, day)}
                    </time>
                  )}
                </button>
              </li>
            ))}
          </ol>
        </section>
      ))}
      {more && (
        <Btn
          className="w-fit"
          onClick={() =>
            void api.history(person, rows?.length ?? 0).then((got) => {
              if (!got) return;
              setRows((r) => [...(r ?? []), ...got.filter((e) => !r?.some((x) => x.id === e.id))]);
              setMore(got.length === PAGE);
            })
          }
        >
          Show older
        </Btn>
      )}
    </div>
  );
}
