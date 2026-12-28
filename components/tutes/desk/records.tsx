"use client";

import { useState } from "react";
import { Booklet } from "@/components/paper/kit";
import { useTuteDesk } from "@/components/tutes/desk/context";
import { plural } from "@/lib/class-desk/todos";
import { formatDate, formatDateTime } from "@/lib/core/format";
import type { TuteSlip } from "@/lib/supabase/database.types";
import { historyToCsv, moveLabel } from "@/lib/tutes/helpers";
import type { TuteMove } from "@/lib/tutes/queries";

/** The slips that were written, newest first. */
export function PastSlips({ slips }: { slips: TuteSlip[] }) {
  const { classes, go, month, tutes } = useTuteDesk();
  return (
    <div className="ps-paper tt-record">
      <div className="ps-holes" />
      <div className="ps-in">
        <div className="ps-head">
          <h2>Past slips</h2>
          <button type="button" className="ps-link" onClick={() => go({ paper: "changes" })}>
            Other stock changes
          </button>
        </div>
        {!slips.length && <p className="tt-calm">The first slip is written when you tick the first name in a class folder.</p>}
        <ul className="tt-lines">
          {slips.map((s) => {
            const here = s.month === month && classes.some((c) => c.id === s.class_id);
            return (
              <li key={s.no}>
                <span className="ps-red tt-no">{s.no}</span>
                <span>
                  {here ? (
                    <button type="button" className="tt-open-slip" onClick={() => go({ class: s.class_id })}>
                      {s.class}
                    </button>
                  ) : (
                    <b>{s.class}</b>
                  )}
                  <small>
                    {plural(s.students, "student")}, {formatDate(s.day)}
                    {s.by && `, ${s.by}`}
                  </small>
                  {s.tutes.some((t) => t.owed > 0) && <small data-tone="bad">{s.tutes.filter((t) => t.owed > 0).map((t) => `${t.owed} still need ${t.name}`).join(", ")}</small>}
                </span>
                <span className="tt-slip-books">
                  {s.tutes.map((t) => (
                    <span key={t.id} title={`${t.name}: ${t.given}`}>
                      <Booklet code={tutes.get(t.id)?.code ?? ""} name={t.name} cover={tutes.get(t.id)?.cover} width={26} plain />
                      <small className="ps-n">{t.given}</small>
                    </span>
                  ))}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** Counts, printed copies, posted and damaged ones: every change that is not a slip. */
export function StockChanges({ moves, tute }: { moves: TuteMove[]; tute?: string }) {
  const { go, month, tutes } = useTuteDesk();
  const [find, setFind] = useState("");
  const [odd, setOdd] = useState(false);
  const own = tute ? moves.filter((m) => m.tuteId === tute) : moves;
  const odds = own.filter((m) => m.flag).length;
  const q = find.trim().toLowerCase();
  const shown = own.filter((m) => (!odd || m.flag) && (!q || `${m.tuteName} ${m.className ?? ""} ${m.note} ${m.by} ${moveLabel(m)}`.toLowerCase().includes(q)));
  const save = () => {
    const url = URL.createObjectURL(new Blob([historyToCsv(shown)], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `tute-stock-changes-${month}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="ps-paper tt-record">
      <div className="ps-holes" />
      <div className="ps-in">
        <div className="ps-head">
          <h2>{(tute && tutes.get(tute)?.name) || "Stock changes"}</h2>
          <button type="button" className="ps-link" onClick={() => go(tute ? { paper: "changes" } : { paper: "slips" })}>
            {tute ? "Every tute" : "Past slips"}
          </button>
        </div>
        {own.length > 0 && (
          <div className="tt-record-bar">
            <input className="ps-field" value={find} placeholder="Tute, person or reason" aria-label="Find a stock change" onChange={(e) => setFind(e.target.value)} />
            {odds > 0 && (
              <button type="button" className="ps-link" aria-pressed={odd} onClick={() => setOdd(!odd)}>
                {odd ? "Show all" : `${odds} looked odd`}
              </button>
            )}
            <button type="button" className="ps-link" disabled={!shown.length} onClick={save}>
              Save as CSV
            </button>
          </div>
        )}
        {!shown.length && <p className="tt-calm">{own.length ? "Nothing matches." : "Nothing has changed yet. Count a tute to start."}</p>}
        <ul className="tt-lines">
          {shown.map((m) => (
            <li key={m.id}>
              <b className="ps-n tt-no" data-tone={m.qty < 0 ? "bad" : "good"}>
                {m.qty > 0 ? `+${m.qty}` : m.qty}
              </b>
              <span>
                <b>{tute ? moveLabel(m) : m.tuteName}</b>
                <small>{[!tute && moveLabel(m), m.className, m.note].filter(Boolean).join(", ")}</small>
                {m.flag && <small data-tone="bad">{m.flag}</small>}
              </span>
              <small>
                {formatDateTime(m.createdAt)}
                {m.by && <br />}
                {m.by}
              </small>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
