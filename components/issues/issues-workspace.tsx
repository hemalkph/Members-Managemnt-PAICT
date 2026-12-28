"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { Dialog } from "radix-ui";
import { motion } from "motion/react";
import { daysWaiting, forMe, isLate, isLater, LATE_DAYS, sameProblems, waited, whatIsWrong } from "@/lib/issues/rules";
import { KIND, type Issue, type IssuesSetup } from "@/lib/issues/types";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { AddBar } from "./add-bar";
import { liveApi, type IssuesApi } from "./api";
import { Conversation } from "./conversation";
import { ForYou } from "./for-you";
import { HistoryView } from "./history-view";
import { ImportDialog } from "./import-dialog";
import { SameView } from "./same-view";
import { TeamDialog, type Candidate } from "./team-dialog";
import { TeamView } from "./team-view";
import { Face, Mark, Press, SI } from "./ui";
import { useIssues } from "./use-issues";
import "./issues.css";

const VIEWS = { you: "For you", team: "Team", same: "Same problem", history: "History" } as const;
type View = keyof typeof VIEWS;

/** Room for the list and the conversation side by side. Below it the conversation covers the screen. */
const WIDE = "(min-width: 1100px)";
const useWide = () =>
  useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );

/** The open issue lives in the address, so a notification can open one and Back on a phone closes it. */
function useOpen(): [string | null, (id: string | null) => void] {
  const open = useSearchParams().get("open");
  const pushed = useRef(false);
  return [
    open,
    (id) => {
      const url = new URL(window.location.href);
      if (id) {
        url.searchParams.set("open", id);
        if (open) window.history.replaceState(null, "", url);
        else {
          window.history.pushState(null, "", url);
          pushed.current = true;
        }
      } else if (open && pushed.current) {
        pushed.current = false;
        window.history.back();
      } else if (open) {
        url.searchParams.delete("open");
        window.history.replaceState(null, "", url);
      }
    },
  ];
}

const students = (n: number) => (n === 1 ? "1 student" : `${n} students`);

export function IssuesWorkspace({
  me,
  setup,
  issues: initial,
  candidates,
  today,
  api = liveApi,
}: {
  me: { id: string; name: string };
  setup: IssuesSetup;
  issues: Issue[];
  /** People a main admin can add; empty for everyone else. */
  candidates: Candidate[];
  today: string;
  api?: IssuesApi;
}) {
  const store = useIssues(api, setup, me, initial);
  const owner = setup.role === "owner";
  const [view, setView] = useState<View>(owner ? "team" : "you");
  const [open, setOpen] = useOpen();
  const [dialog, setDialog] = useState<"team" | "import" | null>(null);
  const wide = useWide();

  const list = forMe(store.issues, me.id, setup.team, today);
  const now = [...list.mine, ...list.waiting];
  const next = now.find((i) => i.id !== open) ?? null;
  const groups = sameProblems(store.issues);
  const waiting = store.issues.filter((i) => !isLater(i, today));
  const mineCounts = owner && !list.mine.length;
  const late = (mineCounts ? waiting : now).filter((i) => isLate(i, today)).length;

  const headline = mineCounts
    ? waiting.length
      ? `${students(waiting.length)} waiting for an answer`
      : "Nobody is waiting"
    : list.mine.length
      ? `${students(list.mine.length)} waiting for you${list.waiting.length ? `, ${list.waiting.length} for anyone` : ""}`
      : list.waiting.length
        ? `${students(list.waiting.length)} waiting for someone to answer`
        : "Nobody is waiting for you";

  const counts: Record<View, number | null> = { you: now.length, team: null, same: groups.length, history: null };
  const talk = open && (
    <Conversation key={open} id={open} api={api} store={store} setup={setup} me={me.id} today={today} next={next} onOpen={setOpen} onClose={() => setOpen(null)} />
  );
  const side = wide && (Boolean(open) || (view === "you" && next !== null));

  return (
    <div className={cn(SI, "si-page")} data-side={side || undefined}>
      <div className="si-left">
        <header className="si-head">
          <div>
            <h1>{headline}</h1>
            <p>
              {late > 0 && `${late === 1 ? "1 has" : `${late} have`} waited longer than ${LATE_DAYS} days.`}
              {store.here.length > 0 && (
                <span className="si-now">
                  {store.here.map((p) => (
                    <Face key={p.id} name={p.name} />
                  ))}
                  {store.here.map((p) => p.name.split(" ")[0]).join(", ")} {store.here.length > 1 ? "are" : "is"} here now
                </span>
              )}
            </p>
          </div>
          {owner && (
            <div className="si-buttons">
              <Press onClick={() => setDialog("import")}>Excel sheet</Press>
              <Press onClick={() => setDialog("team")}>Who works here</Press>
            </div>
          )}
        </header>

        <AddBar api={api} store={store} setup={setup} me={me.id} today={today} onOpen={setOpen} />

        <nav className="si-views" aria-label="Views">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <button key={v} type="button" aria-current={view === v ? "page" : undefined} onClick={() => setView(v)}>
              {view === v && <motion.span layoutId="si-view" transition={tween("move")} className="si-view-on" />}
              <span>
                {VIEWS[v]}
                {counts[v] ? <small>{counts[v]}</small> : null}
              </span>
            </button>
          ))}
        </nav>

        <div className="si-main">
          {view === "you" && <ForYou list={list} store={store} today={today} open={open} onOpen={setOpen} />}
          {view === "team" && <TeamView store={store} setup={setup} me={me.id} today={today} open={open} onOpen={setOpen} />}
          {view === "same" && <SameView groups={groups} api={api} store={store} setup={setup} me={me.id} today={today} />}
          {view === "history" && <HistoryView api={api} setup={setup} me={me.id} today={today} steps={store.steps} onOpen={setOpen} />}
        </div>
      </div>
      {side && (
        <aside className="si-side" aria-label="The open issue">
          {talk || (next && <Start first={next} today={today} groups={groups.length} onOpen={setOpen} onSame={() => setView("same")} />)}
        </aside>
      )}

      {!wide && (
        <Dialog.Root open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)}>
          <Dialog.Portal>
            <Dialog.Content className={cn(SI, "si-full")} aria-describedby={undefined} onOpenAutoFocus={(e) => e.preventDefault()}>
              <Dialog.Title className="sr-only">Student issue</Dialog.Title>
              {talk}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}

      {owner && (
        <>
          <TeamDialog open={dialog === "team"} onOpenChange={(o) => setDialog(o ? "team" : null)} api={api} store={store} setup={setup} candidates={candidates} />
          <ImportDialog open={dialog === "import"} onOpenChange={(o) => setDialog(o ? "import" : null)} api={api} store={store} setup={setup} today={today} />
        </>
      )}
    </div>
  );
}

/** Nothing open yet: the one to begin with. */
function Start({ first, today, groups, onOpen, onSame }: { first: Issue; today: string; groups: number; onOpen: (id: string) => void; onSame: () => void }) {
  const days = daysWaiting(first, today);
  return (
    <div className="si-start" data-kind={first.kind}>
      <p>
        <Mark kind={first.kind} />
        Begin with
      </p>
      <h2>{first.student_name}</h2>
      <p>
        {KIND[first.kind].label}
        {whatIsWrong(first) && `, ${whatIsWrong(first)}`}. Waiting {days ? waited(days) : "since today"}.
      </p>
      <div className="si-buttons">
        <Press tone="ink" onClick={() => onOpen(first.id)}>
          Open
        </Press>
        {groups > 0 && <Press onClick={onSame}>{groups === 1 ? "1 problem many have" : `${groups} problems many have`}</Press>}
      </div>
    </div>
  );
}
