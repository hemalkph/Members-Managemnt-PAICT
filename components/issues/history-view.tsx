"use client";

import { useEffect, useState } from "react";
import { formatDay } from "@/lib/core/format";
import { dateInColombo } from "@/lib/core/month";
import { whatIsWrong } from "@/lib/issues/rules";
import { KIND, type HistoryEntry, type IssuesSetup } from "@/lib/issues/types";
import type { IssuesApi } from "./api";
import { Face, Pick, Press } from "./ui";

const PAGE = 60; // the same as HISTORY_PAGE in lib/issues/queries.ts

const DID: Record<HistoryEntry["kind"], (e: HistoryEntry) => string> = {
  recorded: () => "wrote down",
  took: () => "took",
  passed: (e) => `gave ${e.to_name?.split(" ")[0] ?? "someone"}`,
  put_back: () => "put back",
  note: () => "left a note on",
  later: (e) => `put off to ${formatDay(e.until)}`,
  sent: (e) => `sent ${e.tutes.join(", ")} to`,
  solved: () => "solved",
  reopened: () => "opened again",
  changed: () => "corrected",
  removed: () => "removed",
};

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
    <div className="si-history">
      <div className="si-picks" role="group" aria-label="Whose work">
        <Pick on={person === null} onClick={() => setPerson(null)}>
          Everyone
        </Pick>
        {setup.team.map((t) => (
          <Pick key={t.id} on={person === t.id} onClick={() => setPerson(t.id)}>
            {t.id === me ? "Me" : t.name.split(" ")[0]}
          </Pick>
        ))}
      </div>
      {failed && <p className="si-empty">No connection. Choose a name to try again.</p>}
      {rows && !failed && !rows.length && <p className="si-empty">Nothing yet.</p>}
      {[...days].map(([day, entries]) => (
        <section key={day || "sheet"}>
          <h2 className="si-part">{label(day)}</h2>
          <ol>
            {entries.map((e) => (
              <li key={e.id} data-kind={e.issue.kind}>
                <Face name={e.author_name} />
                <button type="button" onClick={() => onOpen(e.issue_id)}>
                  <span>
                    {e.author === me ? "You" : e.author_name} {DID[e.kind](e)} <b>{e.issue.student_name}</b>
                  </span>
                  <span>{e.body || whatIsWrong({ ...e.issue, tutes_done: [] }) || KIND[e.issue.kind].label}</span>
                </button>
                {e.at && !e.from_sheet && (
                  <time dateTime={e.at}>
                    {new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Colombo" }).format(new Date(e.at))}
                  </time>
                )}
              </li>
            ))}
          </ol>
        </section>
      ))}
      {more && (
        <Press
          onClick={() =>
            void api.history(person, rows?.length ?? 0).then((got) => {
              if (!got) return;
              setRows((r) => [...(r ?? []), ...got.filter((e) => !r?.some((x) => x.id === e.id))]);
              setMore(got.length === PAGE);
            })
          }
        >
          Show older
        </Press>
      )}
    </div>
  );
}
