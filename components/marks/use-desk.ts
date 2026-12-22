"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { isLeaving, onSignOut } from "@/lib/marks/before-sign-out";
import { applyChanges, applyResults, mergeRows, overlayRows, toConfig, toCounts, type Changes } from "@/lib/marks/desk";
import { boxName, EMPTY_BOX, keyOf, waitingElsewhere } from "@/lib/marks/outbox";
import type { DeskData } from "@/lib/marks/queries";
import { createSender, type Answer, type Post, type SenderState } from "@/lib/marks/sender";
import { entryOf, marksIn, type EntryStatus, type Me, type SheetRow, type StudentLite } from "@/lib/marks/types";

const NEWS_MS = 15_000;
const TIMEOUT_MS = 20_000;
const NOTHING: SenderState = { box: EMPTY_BOX, unsent: 0, problem: null, since: null, stored: true };
const nothing = () => NOTHING;
const never = () => () => {};

const post =
  (examId: string): Post =>
  async (edits): Promise<Answer> => {
    const res = await fetch("/api/marks/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ examId, edits }),
      // Still arrives when the phone locks or the tab closes right after the last mark.
      keepalive: true,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await res.json().catch(() => null);
    if (res.ok && Array.isArray(body?.results)) return { ok: true, results: body.results };
    // Our own answers say what is wrong. Anything else, such as a server that is busy, is like no connection.
    return { ok: false, again: res.status !== 400, error: (res.status < 500 && body?.error) || "offline" };
  };

async function read<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export type Desk = ReturnType<typeof useDesk>;
/** Where a paper stands on this device: typed and on its way, or waiting for a person to decide. */
export type PaperState = "saving" | "offline" | "clash" | "refused" | null;

/**
 * One exam: what the database has, the marks typed here, and the news of the other markers.
 * `hall` is the hall of the papers on the desk.
 */
export function useDesk(initial: DeskData, me: Me, hall: string | null) {
  const examId = initial.config.examId;
  const [saved, setSaved] = useState(initial);
  const students = useMemo(() => new Map(saved.students.map((s) => [s.id, s])), [saved.students]);

  const [sender] = useState(() =>
    typeof window === "undefined"
      ? null
      : createSender({
          store: window.localStorage,
          name: boxName(me.id, examId),
          post: post(examId),
          onAnswer: (results, sent) => {
            setSaved((d) => {
              const known = new Map(d.students.map((s) => [s.id, s]));
              return { ...d, rows: applyResults(d.rows, results, sent, me.id, known) };
            });
            const taken = results.find((r) => r.result === "not_yours");
            if (taken) toast.info(`This paper is given to ${taken.byName ?? "another marker"}`, { description: "Your mark was not saved." });
          },
        }),
  );
  const sending = useSyncExternalStore(sender?.subscribe ?? never, sender?.get ?? nothing, nothing);
  const rows = useMemo(() => overlayRows(saved.rows, sending.box, students), [saved.rows, sending.box, students]);

  // ---------------------------------------------------------------- news
  const last = useRef({ now: initial.now, key: initial.sheetsKey, at: 0 });
  const busy = useRef<Promise<void> | null>(null);

  const look = useCallback(async () => {
    const news = await read<Changes>(`/api/marks/changes?exam=${examId}&since=${encodeURIComponent(last.current.now)}`);
    if (!news) return;
    if (news.sheets_key === last.current.key) {
      last.current = { now: news.now, key: news.sheets_key, at: Date.now() };
      setSaved((d) => {
        const config = { ...d.config, ...toConfig(news) };
        const counts = toCounts(news);
        const same = <T,>(old: T, next: T) => (JSON.stringify(old) === JSON.stringify(next) ? old : next);
        return { ...d, config: same(d.config, config), counts: same(d.counts, counts), rows: applyChanges(d.rows, news) };
      });
      return;
    }
    const all = await read<DeskData>(`/api/marks/desk?exam=${examId}`);
    if (!all) return;
    last.current = { now: all.now, key: all.sheetsKey, at: Date.now() };
    setSaved((d) => ({ ...all, rows: mergeRows(d.rows, all.rows) }));
  }, [examId]);

  /** Read what changed now. A look that started before this one is not enough, so it waits for it first. */
  const refresh = useCallback(async () => {
    while (busy.current) await busy.current;
    busy.current = look().finally(() => void (busy.current = null));
    await busy.current;
  }, [look]);

  /** Read the whole list again, with its online answers. */
  const reload = useCallback(async () => {
    last.current = { ...last.current, key: "" };
    await refresh();
  }, [refresh]);

  useEffect(() => {
    if (!sender) return;
    sender.start();
    const due = () => {
      if (document.visibilityState === "visible" && !busy.current && Date.now() - last.current.at >= NEWS_MS - 500) void refresh();
    };
    last.current.at = Date.now();
    // Coming back within 30 seconds reuses the page as it was, so its list can already be old.
    if (Date.now() - Date.parse(last.current.now) > 2_000) void refresh();
    const timer = setInterval(due, NEWS_MS);
    const back = () => {
      sender.wake();
      due();
    };
    const ask = (e: BeforeUnloadEvent) => {
      if (sender.get().unsent > 0 && !isLeaving()) e.preventDefault();
    };
    const release = onSignOut({ flush: sender.flush, unsent: () => sender.get().unsent });
    window.addEventListener("online", back);
    window.addEventListener("beforeunload", ask);
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(timer);
      release();
      window.removeEventListener("online", back);
      window.removeEventListener("beforeunload", ask);
      document.removeEventListener("visibilitychange", back);
      sender.stop();
    };
  }, [sender, refresh]);

  const [elsewhere, setElsewhere] = useState<{ examId: string; count: number }[]>([]);
  useEffect(() => queueMicrotask(() => setElsewhere(waitingElsewhere(window.localStorage, me.id, examId))), [me.id, examId]);

  // ---------------------------------------------------------------- marks
  const { operator, canEnter, halls, id: myId } = me;
  const open = saved.config.state === "open";

  /** The person can change this paper: it is in their hall and free or theirs, or they are an Operator. */
  const canMark = useCallback(
    (row: SheetRow, partId: string) => {
      const { assignedTo } = entryOf(row, partId);
      return open && canEnter && marksIn(halls, row.centreId) && (operator || !assignedTo || assignedTo === myId);
    },
    [open, canEnter, operator, halls, myId],
  );

  /** `version` is the one that was on screen when the person started typing. */
  const enter = useCallback(
    (row: SheetRow, partId: string, status: EntryStatus, marks: number | null, version?: number, centreId?: string | null) => {
      const entry = entryOf(row, partId);
      if (entry.status === status && entry.marks === marks) return;
      sender?.add({
        studentId: row.student.id,
        partId,
        status,
        marks,
        version: version ?? entry.version,
        // A student with no hall takes the one their paper came from. Nobody sat anywhere for a paper they did not write.
        centreId:
          row.sheetId && (row.centreId || status !== "marked") ? null : (centreId ?? row.centreId ?? (operator ? null : hall)),
      });
    },
    [sender, operator, hall],
  );

  const { box, problem } = sending;
  const stateOf = useCallback(
    (studentId: string, partId: string): PaperState => {
      const key = keyOf(studentId, partId);
      if (box.clashes[key]) return "clash";
      if (box.refused[key]) return "refused";
      return box.waiting[key] || box.sending[key] ? (problem ? "offline" : "saving") : null;
    },
    [box, problem],
  );

  /** A student found or added outside this exam's list. */
  const know = useCallback((student: StudentLite) => {
    setSaved((d) => (d.students.some((s) => s.id === student.id) ? d : { ...d, students: [...d.students, student] }));
  }, []);

  return {
    examId,
    me,
    open,
    config: saved.config,
    counts: saved.counts,
    rows,
    students,
    sending,
    sender,
    elsewhere,
    refresh,
    reload,
    answers: saved.answers,
    answerSheets: saved.answerSheets,
    canMark,
    enter,
    stateOf,
    know,
  };
}
