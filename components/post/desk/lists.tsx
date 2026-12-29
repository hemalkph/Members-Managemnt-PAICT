"use client";

import { useRef } from "react";
import { FileSpreadsheetIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Folder, FolderMark } from "@/components/paper/folder";
import { PenTick, SOFT } from "@/components/paper/kit";
import { plural, useDesk } from "@/components/post/desk/context";
import type { FileJob, useLists } from "@/components/post/desk/use-lists";
import { Flat } from "@/components/post/sheet/parcels";
import { SPECIAL } from "@/lib/post/desk";

const names = (list: { name: string }[]) => list.slice(0, 3).map((r) => r.name).join(", ") + (list.length > 3 ? ` and ${list.length - 3} more` : "");

/** A button that opens the file window. */
export function ChooseFiles({ onFiles, className = "ps-pill", children }: { onFiles: (files: File[]) => void; className?: string; children: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept=".csv,.xlsx"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}

/** Drop every list at once. Each sheet finds its own class folder; only one that can't is asked about. */
export function Lists({ lists, over, first, nobody }: { lists: ReturnType<typeof useLists>; over: boolean; first: boolean; /** Lists are here, and everybody on them was sent everything already. */ nobody: boolean }) {
  const { before, canEdit, round } = useDesk();
  const { jobs } = lists;
  const working = jobs.length > 0;
  return (
    <div className="ps-b">
      <div className="ps-obj dk-drop" data-over={over ? "" : undefined}>
        <div className="dk-drop-folder">
          <Folder hue={250} books={[]} over={over || jobs.some((j) => j.state === "saving")}>
            <AnimatePresence>
              {(over || !working) && (
                <motion.span
                  key="sheets"
                  className="dk-sheets"
                  initial={{ y: -40, opacity: 0 }}
                  animate={{ y: over ? -8 : 0, opacity: 1 }}
                  exit={{ y: 70, opacity: 0, transition: { duration: 0.25 } }}
                  transition={SOFT}
                >
                  <i />
                  <i />
                  <i />
                </motion.span>
              )}
            </AnimatePresence>
          </Folder>
        </div>
      </div>
      {working ? (
        <ul className="ps-need dk-jobs" aria-live="polite">
          <AnimatePresence initial={false}>
            {jobs.map((j) => (
              <motion.li key={j.id} layout initial={{ y: -18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={SOFT}>
                <Job job={j} lists={lists} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      ) : (
        <>
          <h2>
            {over
              ? "Let go to add the lists"
              : !canEdit
                ? "The lists are not here yet"
                : nobody
                  ? "Nobody new in these lists"
                  : !first
                    ? "Drop more lists here"
                    : before.length
                      ? `Drop the lists for round ${round} here`
                      : "Drop this month's lists here"}
          </h2>
          <p className="ps-q">
            {!canEdit
              ? "Somebody who prepares Speed Post adds them first."
              : nobody
                ? "Everybody was sent these tutes already. Add another list when more students come."
                : before.length
                  ? `The whole list from the LMS is fine. Students already in ${before.length === 1 ? `round ${before[0]}` : "an earlier round"} are found and left out.`
                  : "The Speed Post files from the LMS, all together. Each one goes to its own class."}
          </p>
        </>
      )}
      {canEdit && (
        <div className="ps-act">
          <ChooseFiles onFiles={lists.add} className={working ? "ps-ghost" : undefined}>
            {working ? "Add another file" : "Choose files"}
          </ChooseFiles>
        </div>
      )}
    </div>
  );
}

function Job({ job, lists }: { job: FileJob; lists: ReturnType<typeof useLists> }) {
  const { cards, hues } = useDesk();
  const card = cards.find((c) => c.id === job.cardId);
  const special = job.cardId === SPECIAL;
  const diff = job.upload?.diff;
  return (
    <>
      <span className="dk-job-mark">{special ? <Flat width={30} tutes={8} /> : card ? <FolderMark hue={hues.get(card.id) ?? 255} full over={job.state === "saving"} /> : <FileSpreadsheetIcon className="size-5" aria-hidden />}</span>
      <div>
        {special ? "Special students" : card ? card.name : job.name}
        <small>
          {job.state === "reading" && "Reading"}
          {job.state === "saving" && `Putting in ${plural(job.students, "student")}`}
          {job.state === "saved" && plural(job.students, "student")}
          {job.state === "ask" && `${plural(job.students, "student")}${job.code ? ` with “${job.code}”` : ""}. Which class is this?`}
          {job.state === "failed" && <span className="ps-bad">{job.error}</span>}
          {job.state === "check" && `${job.name}, ${plural(job.students, "student")}`}
        </small>
        {job.state === "ask" && (
          <div className="dk-which">
            {cards
              .filter((c) => !c.archived)
              .map((c) => (
                <button key={c.id} type="button" onClick={() => lists.choose(job, c.id)}>
                  <FolderMark hue={hues.get(c.id) ?? 255} full={false} />
                  {c.name}
                </button>
              ))}
          </div>
        )}
        {job.state === "check" && diff && (
          <>
            <p className="mt-2">This class already has a list. The new one would</p>
            <ul className="dk-diff">
              {diff.removed.length > 0 && (
                <li>
                  take off {plural(diff.removed.length, "student")}: {names(diff.removed)}
                </li>
              )}
              {diff.added.length > 0 && <li>add {plural(diff.added.length, "student")}</li>}
              {diff.changed.some((c) => c.conflict) && (
                <li>write over what you changed by hand for {names(diff.changed.filter((c) => c.conflict))}</li>
              )}
            </ul>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <button type="button" className="ps-pill" onClick={() => lists.replace(job)}>
                Use the new list
              </button>
              <button type="button" className="ps-link" onClick={() => lists.drop(job.id)}>
                Keep the old one
              </button>
            </div>
          </>
        )}
      </div>
      {job.state === "saved" && (
        <span className="dk-tick">
          <PenTick on />
        </span>
      )}
      {(job.state === "failed" || job.state === "ask") && (
        <button type="button" className="ps-link" onClick={() => (job.state === "failed" && job.rows && job.cardId ? lists.retry(job) : lists.drop(job.id))}>
          {job.state === "failed" && job.rows && job.cardId ? "Try again" : "Leave it out"}
        </button>
      )}
    </>
  );
}
