"use client";

import { AnimatePresence } from "motion/react";
import type { Issue } from "@/lib/issues/types";
import type { Mine } from "@/lib/issues/rules";
import { IssueRow } from "./issue-row";
import type { Issues } from "./use-issues";

/** Mine first, then the ones nobody has, then what I put off to another day. */
export function ForYou({
  list,
  store,
  today,
  open,
  onOpen,
}: {
  list: Mine;
  store: Issues;
  today: string;
  open: string | null;
  onOpen: (id: string) => void;
}) {
  const part = (title: string, issues: Issue[], take = false) =>
    issues.length > 0 && (
      <section>
        <h2 className="si-part">
          {title} <span>{issues.length}</span>
        </h2>
        <ul className="si-rows">
          <AnimatePresence mode="popLayout" initial={false}>
            {issues.map((i) => (
              <IssueRow
                key={i.id}
                issue={i}
                today={today}
                open={open === i.id}
                here={store.here.filter((p) => p.open.includes(i.id))}
                onOpen={() => onOpen(i.id)}
                onTake={take ? () => void store.take(i) : undefined}
              />
            ))}
          </AnimatePresence>
        </ul>
      </section>
    );
  if (!list.mine.length && !list.waiting.length && !list.later.length)
    return <p className="si-empty">Every student has an answer. When someone writes, put their name in the bar above.</p>;
  return (
    <div className="si-parts">
      {part("Yours", list.mine)}
      {part("Waiting for anyone", list.waiting, true)}
      {part("Later", list.later)}
    </div>
  );
}
