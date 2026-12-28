"use client";

import { useState } from "react";
import { toast } from "sonner";
import { daysWaiting, holderOf, missing, waited, type SameProblem } from "@/lib/issues/rules";
import { KIND, type IssuesSetup } from "@/lib/issues/types";
import type { IssuesApi } from "./api";
import { Mark, Pick, Press } from "./ui";
import type { Issues } from "./use-issues";

/** Students with the same problem, answered together. */
export function SameView({
  groups,
  api,
  store,
  setup,
  me,
  today,
}: {
  groups: SameProblem[];
  api: IssuesApi;
  store: Issues;
  setup: IssuesSetup;
  me: string;
  today: string;
}) {
  if (!groups.length) return <p className="si-empty">No two students have the same problem now.</p>;
  return (
    <div className="si-same">
      {groups.map((g) => (
        <Group key={g.key} group={g} api={api} store={store} setup={setup} me={me} today={today} />
      ))}
    </div>
  );
}

function Group({
  group: g,
  api,
  store,
  setup,
  me,
  today,
}: {
  group: SameProblem;
  api: IssuesApi;
  store: Issues;
  setup: IssuesSetup;
  me: string;
  today: string;
}) {
  const [off, setOff] = useState<string[]>([]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const free = g.issues.filter((i) => {
    const h = holderOf(i, setup.team);
    return !h || h.id === me;
  });
  const chosen = free.filter((i) => !off.includes(i.id));

  const solve = async () => {
    const ids = chosen.map((i) => i.id);
    const was = store.before(ids);
    const sent = (i: (typeof chosen)[number]) => (g.tute ? missing(i).filter((t) => t.toLowerCase() === g.tute!.toLowerCase()) : []);
    setBusy(true);
    const res = await store.act(
      Object.fromEntries(
        chosen.map((i) => [
          i.id,
          sent(i).length === missing(i).length
            ? { state: "solved" as const, holder: me, solved_by: me }
            : { tutes_done: [...i.tutes_done, ...sent(i)] },
        ]),
      ),
      () => api.solve({ ids, tutes: g.tute ? [g.tute] : null, body: body.trim(), waybill: "" }),
    );
    setBusy(false);
    if (!res.ok) return;
    const n = (o: string) => (res.data ?? []).filter((r) => r.outcome === o).length;
    const kept = n("taken") + n("already");
    const parts = [
      n("solved") > 0 && `${n("solved")} solved`,
      n("part") > 0 && `${n("part")} still ${n("part") === 1 ? "waits" : "wait"} for another tute`,
      kept > 0 && `${kept} left to the person who has ${kept === 1 ? "it" : "them"}`,
    ].filter(Boolean);
    if (n("solved") + n("part") > 0) store.said(parts.join(", "), ids, was);
    else toast(parts.join(", ") || "Nothing changed");
    setBody("");
  };

  return (
    <section className="si-group" data-kind={g.kind}>
      <header>
        <p>
          <Mark kind={g.kind} />
          {KIND[g.kind].label}
        </p>
        <h2>{g.title}</h2>
        <span>{g.issues.length} students</span>
      </header>
      <div className="si-picks">
        {g.issues.map((i) => {
          const h = holderOf(i, setup.team);
          const theirs = h && h.id !== me;
          return (
            <Pick
              key={i.id}
              on={!theirs && !off.includes(i.id)}
              disabled={Boolean(theirs)}
              onClick={() => setOff((o) => (o.includes(i.id) ? o.filter((x) => x !== i.id) : [...o, i.id]))}
            >
              {i.student_name}
              <small>{theirs ? `with ${store.nameOf(h.id)}` : waited(daysWaiting(i, today))}</small>
            </Pick>
          );
        })}
      </div>
      {free.length > 0 && (
        <form
          className="si-group-foot"
          onSubmit={(e) => {
            e.preventDefault();
            if (chosen.length && !busy) void solve();
          }}
        >
          <div className="si-picks">
            {KIND[g.kind].answers.map((a) => (
              <Pick key={a} on={body === a} onClick={() => setBody(body === a ? "" : a)}>
                {a}
              </Pick>
            ))}
          </div>
          <input
            className="si-input"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="What did you do?"
            aria-label="What did you do?"
            maxLength={1000}
          />
          <Press type="submit" tone="ink" disabled={!chosen.length || busy}>
            {chosen.length ? `Solved for ${chosen.length}` : "Choose students"}
          </Press>
        </form>
      )}
    </section>
  );
}
