"use client";

import { useState } from "react";
import { AnimatePresence } from "motion/react";
import { daysWaiting, holderOf, inOrder, isLate, waited } from "@/lib/issues/rules";
import type { Issue, IssuesSetup, Teammate } from "@/lib/issues/types";
import { IssueRow } from "./issue-row";
import { Face } from "./ui";
import type { Issues } from "./use-issues";

/** Who has what. On a laptop an issue can be dragged to someone else; everywhere, "Pass to" does the same. */
export function TeamView({
  store,
  setup,
  me,
  today,
  open,
  onOpen,
}: {
  store: Issues;
  setup: IssuesSetup;
  me: string;
  today: string;
  open: string | null;
  onOpen: (id: string) => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const [drag, setDrag] = useState<Issue | null>(null);
  const people: (Teammate | null)[] = [null, ...setup.team];

  return (
    <div className="si-team">
      {people.map((p) => {
        const key = p?.id ?? "nobody";
        const issues = inOrder(
          store.issues.filter((i) => (holderOf(i, setup.team)?.id ?? null) === (p?.id ?? null)),
          null,
          today,
        );
        // A main admin who only watches does not need an empty column.
        if (p?.owner && !issues.length && !drag && p.id !== me) return null;
        const late = issues.filter((i) => isLate(i, today)).length;
        const oldest = Math.max(0, ...issues.map((i) => daysWaiting(i, today)));
        const facts = [
          issues.length ? `${issues.length} now` : "Nothing now",
          late > 0 && `${late} too long, longest ${waited(oldest)}`,
          p && p.solved_week > 0 && `${p.solved_week} solved this week`,
        ].filter(Boolean);
        const here = p && store.here.some((h) => h.id === p.id);
        return (
          <section
            key={key}
            className="si-person"
            data-over={(over === key && drag && drag.holder !== (p?.id ?? null)) || undefined}
            onDragOver={(e) => {
              if (!drag) return;
              e.preventDefault();
              setOver(key);
            }}
            onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(null)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              if (drag && drag.holder !== (p?.id ?? null)) void store.pass(drag, p?.id ?? null);
              setDrag(null);
            }}
          >
            <header>
              {p ? <Face name={p.name} /> : <span aria-hidden className="si-nobody" />}
              <h2>
                {p ? (p.id === me ? "You" : p.name) : "Nobody yet"}
                {here && <span>here now</span>}
              </h2>
              <p>{facts.join(", ")}</p>
            </header>
            <ul className="si-rows">
              <AnimatePresence mode="popLayout" initial={false}>
                {issues.map((i) => {
                  const canPass = !p || p.id === me || setup.role === "owner";
                  return (
                    <IssueRow
                      key={i.id}
                      issue={i}
                      today={today}
                      open={open === i.id}
                      here={store.here.filter((h) => h.open.includes(i.id) && h.id !== p?.id)}
                      onOpen={() => onOpen(i.id)}
                      onDrag={canPass ? (moving) => setDrag(moving ? i : null) : undefined}
                    />
                  );
                })}
              </AnimatePresence>
            </ul>
          </section>
        );
      })}
    </div>
  );
}
