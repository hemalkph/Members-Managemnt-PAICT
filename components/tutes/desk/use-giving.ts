"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { undoToast } from "@/components/paper/kit";
import { giveTutesAction, loadTuteStudentsAction, takeBackTutesAction } from "@/lib/actions/tutes";
import { attempt, type ActionResult } from "@/lib/core/action-result";
import { plural } from "@/lib/class-desk/todos";
import type { GiveClass, GiveStudent } from "@/lib/supabase/database.types";
import { givingNow, isWaiting, planGive } from "@/lib/tutes/folders";

/** Names ticked on this screen that the page's own numbers do not include yet. */
type Tick = { id: string; classId: string; before: GiveStudent[]; ids: string[]; moved: Record<string, number>; given: number; owed: number; saved?: boolean };
type List = { classId: string; students: GiveStudent[] } | { classId: string; error: string };

/** Names ticked within this time are saved together. */
const TOGETHER = 500;

/**
 * Ticking names. A tick shows at once and is saved half a second later with the ones around it, so a queue of
 * students can be ticked as fast as a finger moves. A refused save puts its ticks back.
 */
export function useGiving({ month, classes, openId, stocked, refresh }: { month: string; classes: GiveClass[]; openId: string | null; /** Free copies as the page read them. */ stocked: (tute: string) => number; refresh: () => void }) {
  const [list, setList] = useState<List | null>(null);
  const [ticks, setTicks] = useState<Tick[]>([]);
  const [ticked, setTicked] = useState<{ id: string; name: string; classId: string }[]>([]);
  const recent = ticked.filter((r) => r.classId === openId).slice(0, 5);
  const [saving, setSaving] = useState(0);
  // The page has read the numbers again, with every saved tick in them.
  const [from, setFrom] = useState(classes);
  if (from !== classes) {
    setFrom(classes);
    setTicks(ticks.filter((t) => !t.saved));
  }
  const movedOf = (tute: string, classId?: string) => ticks.reduce((n, t) => n + (!classId || t.classId === classId ? (t.moved[tute] ?? 0) : 0), 0);
  const free = (tute: string) => stocked(tute) - movedOf(tute);

  const queue = useRef<Tick[]>([]);
  /** Students whose tick is on its way: a list read meanwhile does not know about them. */
  const onTheWay = useRef(new Set<string>());
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const soon = useRef<ReturnType<typeof setTimeout>>(undefined);
  const quiet = useRef<ReturnType<typeof setTimeout>>(undefined);

  const live = useRef({ openId, classes, refresh });
  useEffect(() => {
    live.current = { openId, classes, refresh };
  });
  /** Read the page again once nobody has ticked for a moment. */
  const settleSoon = (ms = 900) => {
    clearTimeout(quiet.current);
    quiet.current = setTimeout(() => (queue.current.length ? settleSoon() : live.current.refresh()), ms);
  };

  const read = (classId: string) => attempt(() => loadTuteStudentsAction(classId, month));
  const show = (classId: string, res: ActionResult<GiveStudent[]>) => {
    if (live.current.openId !== classId) return;
    if (!res.ok) return setList({ classId, error: res.error });
    const c = live.current.classes.find((x) => x.id === classId);
    const now = c ? givingNow(c) : [];
    setList((cur) => {
      const before = cur?.classId === classId && "students" in cur ? cur.students : null;
      const at = new Map(before?.map((s, i) => [s.id, i]));
      const students = res.data!.map((s) => (onTheWay.current.has(s.id) && before?.[at.get(s.id) ?? -1]) || s);
      // Waiting names first when the folder opens. After that nobody moves, so a finger never lands on the wrong name.
      const place = (s: GiveStudent) => (before ? (at.get(s.id) ?? before.length) : isWaiting(s, now) ? 0 : 1);
      return { classId, students: students.map((s, i) => ({ s, i })).sort((a, b) => place(a.s) - place(b.s) || a.i - b.i).map(({ s }) => s) };
    });
  };
  const load = async (classId: string) => show(classId, await read(classId));
  const readOpen = useEffectEvent((id: string) => read(id).then((res) => show(id, res)));
  useEffect(() => {
    if (openId) void readOpen(openId);
  }, [openId, month]);

  const send = (classId: string, batch: Tick[]) => {
    const request_id = crypto.randomUUID();
    const ids = new Set(batch.map((t) => t.id));
    const students = batch.flatMap((t) => t.ids);
    const done = line.current.then(async () => {
      const res = await attempt(() => giveTutesAction({ class_id: classId, month, students, request_id }));
      students.forEach((s) => onTheWay.current.delete(s));
      setTicks((all) => (res.ok ? all.map((t) => (ids.has(t.id) ? { ...t, saved: true } : t)) : all.filter((t) => !ids.has(t.id))));
      if (!res.ok) toast.error(res.error);
      const sum = (key: "given" | "owed") => batch.reduce((n, t) => n + t[key], 0);
      // Not what this screen expected: somebody else is giving out too, so read the names again.
      if (!res.ok || res.data!.given !== sum("given") || res.data!.owed !== sum("owed")) await load(classId);
      settleSoon();
      return res.ok;
    });
    line.current = done;
    return { request_id, done };
  };
  const flush = () => {
    clearTimeout(soon.current);
    soon.current = undefined;
    const waiting = queue.current.splice(0);
    for (const classId of new Set(waiting.map((t) => t.classId))) send(classId, waiting.filter((t) => t.classId === classId));
  };
  const flushNow = useEffectEvent(flush);
  useEffect(() => {
    const away = () => document.visibilityState === "hidden" && flushNow();
    document.addEventListener("visibilitychange", away);
    return () => {
      document.removeEventListener("visibilitychange", away);
      flushNow();
    };
  }, []);

  const students = list?.classId === openId && list && "students" in list ? list.students : null;
  /** On top of the newest list, so a tap that lands while a save comes back loses nothing. */
  const change = (to: GiveStudent[]) => setList((cur) => (cur && "students" in cur ? { ...cur, students: cur.students.map((s) => to.find((x) => x.id === s.id) ?? s) } : cur));
  const tick = (c: GiveClass, ids: string[]): Tick | null => {
    if (!students) return null;
    const plan = planGive(students, givingNow(c), free, ids);
    if (!plan.served.length) return null;
    const t: Tick = { id: crypto.randomUUID(), classId: c.id, before: students.filter((s) => plan.served.includes(s.id)), ids: plan.served, moved: plan.moved, given: plan.given, owed: plan.owed };
    plan.served.forEach((s) => onTheWay.current.add(s));
    change(plan.students.filter((s) => plan.served.includes(s.id)));
    setTicks((all) => [...all, t]);
    setTicked((all) => [...t.before.slice(-5).map((s) => ({ id: s.id, name: s.name, classId: c.id })), ...all.filter((r) => r.classId === c.id)].slice(0, 9));
    return t;
  };

  /** Anything else that changes what was given: in turn, then the names and numbers are read again. */
  const run = <T,>(classId: string, fn: () => Promise<ActionResult<T>>, after?: (data: T | undefined) => void) => {
    flush();
    setSaving((n) => n + 1);
    line.current = line.current.then(async () => {
      const res = await attempt(fn);
      setSaving((n) => n - 1);
      if (res.ok) after?.(res.data);
      else toast.error(res.error);
      settleSoon(0);
      if (live.current.openId === classId) await load(classId);
    });
  };

  const give = (c: GiveClass, student: string) => {
    const t = tick(c, [student]);
    if (!t) return;
    queue.current.push(t);
    soon.current ??= setTimeout(flush, TOGETHER);
  };

  const giveEveryone = async (c: GiveClass) => {
    if (!students) return;
    flush();
    const t = tick(c, students.filter((s) => isWaiting(s, givingNow(c))).map((s) => s.id));
    if (!t) return;
    const { request_id, done } = send(c.id, [t]);
    if (await done) undoToast(`${plural(t.ids.length, "student")} given`, () => run(c.id, () => takeBackTutesAction({ class_id: c.id, month, request_id })));
  };

  const takeBack = (c: GiveClass, s: GiveStudent) => {
    setTicked((all) => all.filter((r) => r.id !== s.id));
    // Still waiting to be saved: it never happened.
    const at = queue.current.findIndex((t) => t.ids[0] === s.id);
    if (at >= 0) {
      const [t] = queue.current.splice(at, 1);
      onTheWay.current.delete(s.id);
      setTicks((all) => all.filter((x) => x.id !== t.id));
      return change(t.before);
    }
    change([{ ...s, have: [], owed: [] }]);
    run(
      c.id,
      () => takeBackTutesAction({ class_id: c.id, month, student: s.id }),
      () => undoToast(`Taken back from ${s.name}`, () => run(c.id, () => giveTutesAction({ class_id: c.id, month, students: [s.id], request_id: crypto.randomUUID() }))),
    );
  };

  return {
    students,
    error: list?.classId === openId && list && "error" in list ? list.error : null,
    retry: () => openId && void load(openId),
    recent,
    saving: saving > 0,
    movedOf,
    free,
    /** Students of a class who still have to come. */
    waiting: (c: GiveClass) => {
      if (c.id !== openId || !students) return Math.max(c.waiting - ticks.reduce((n, t) => n + (t.classId === c.id ? t.ids.length : 0), 0), 0);
      const now = givingNow(c);
      const heads = Math.min(...c.tutes.filter((t) => !t.later).map((t) => t.heads));
      return Math.max(students.filter((s) => isWaiting(s, now)).length - (now.length ? heads : 0), 0);
    },
    give,
    giveEveryone,
    takeBack,
    run,
  };
}
export type Giving = ReturnType<typeof useGiving>;
