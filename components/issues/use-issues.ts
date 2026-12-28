"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { attempt, type ActionResult } from "@/lib/core/action-result";
import type { Issue, IssuesSetup } from "@/lib/issues/types";
import type { Here, IssuesApi, Live } from "./api";

type Rows = Record<string, Issue>;
type Change = Record<string, Partial<Issue>>;
const byId = (issues: Issue[]): Rows => Object.fromEntries(issues.map((i) => [i.id, i]));

const patched = (rows: Rows, change: Change): Rows => {
  const out = { ...rows };
  for (const [id, part] of Object.entries(change)) if (out[id]) out[id] = { ...out[id], ...part };
  return out;
};

/**
 * The issues on screen. A press shows at once, then the server is asked; if it says no, the screen
 * goes back and says why. Other people's changes come in live.
 */
export function useIssues(api: IssuesApi, setup: IssuesSetup, me: { id: string; name: string }, initial: Issue[]) {
  const router = useRouter();
  const [rows, setRows] = useState<Rows>(() => byId(initial));
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setRows(byId(initial));
  }
  /** Presses still on their way to the server, on top of the rows. */
  const [pending, setPending] = useState<{ key: number; change: Change }[]>([]);
  /** Goes up after each of my own steps, so the open conversation reads its lines again. */
  const [steps, setSteps] = useState(0);
  const [here, setHere] = useState<Here[]>([]);
  const nextKey = useRef(0);
  const live = useRef<Live | null>(null);

  const all = useMemo(() => pending.reduce((r, p) => patched(r, p.change), rows), [rows, pending]);
  const issues = useMemo(() => Object.values(all).filter((i) => i.state === "open" && !i.removed_at), [all]);

  const changed = useEffectEvent((incoming: Issue[]) =>
    setRows((old) => {
      const out = { ...old };
      for (const i of incoming) if (!out[i.id] || Date.parse(i.updated_at) >= Date.parse(out[i.id].updated_at || "1970")) out[i.id] = i;
      return out;
    }),
  );
  const stale = useEffectEvent(() => router.refresh());
  const meName = me.name;
  useEffect(() => {
    const connection = api.connect(
      { id: me.id, name: meName },
      { changed: (r) => changed(r), stale: () => stale(), here: (p) => setHere(p.filter((x) => x.id !== me.id)) },
    );
    live.current = connection;
    return () => {
      live.current = null;
      connection.close();
    };
  }, [api, me.id, meName]);
  const look = useCallback((id: string | null) => live.current?.look(id), []);

  /** Shows the change, asks the server, and keeps it or puts it back. `keep` reads the answer: it can still be a no. */
  async function act<T>(
    change: Change,
    call: () => Promise<ActionResult<T>>,
    keep: (answer: T | undefined) => boolean = () => true,
  ): Promise<ActionResult<T>> {
    const key = ++nextKey.current;
    setPending((p) => [...p, { key, change }]);
    const res = await attempt(call);
    setPending((p) => p.filter((x) => x.key !== key));
    if (res.ok) {
      if (keep(res.data)) setRows((r) => patched(r, change));
      setSteps((n) => n + 1);
      router.refresh();
    } else toast.error(res.error);
    return res;
  }

  const nameOf = (id: string | null) => (id === me.id ? "You" : (setup.team.find((t) => t.id === id)?.name.split(" ")[0] ?? "Someone"));

  /** Says what happened, with one press to take it back. */
  function said(message: string, ids: string[], before: Change) {
    toast(message, {
      duration: 8000,
      action: {
        label: "Undo",
        onClick: () =>
          void act(before, () => api.undo({ ids }), Boolean).then((res) => {
            if (res.ok && !res.data) toast("Someone worked on it after you, so it stays as it is");
          }),
      },
    });
  }

  const before = (ids: string[]): Change => Object.fromEntries(ids.flatMap((id) => (all[id] ? [[id, all[id]]] : [])));

  return {
    all,
    issues,
    here,
    steps,
    look,
    act,
    said,
    before,
    nameOf,
    /** A new issue is on screen before the server has it. */
    async add(issue: Issue, call: () => Promise<ActionResult<unknown>>) {
      setRows((r) => ({ ...r, [issue.id]: issue }));
      const res = await act({}, call);
      if (!res.ok) setRows((r) => Object.fromEntries(Object.entries(r).filter(([id]) => id !== issue.id)));
      return res.ok;
    },
    async take(issue: Issue) {
      const was = before([issue.id]);
      const res = await act({ [issue.id]: { holder: me.id, later_until: null } }, () => api.take(issue.id), (who) => who === me.id);
      if (!res.ok || !res.data) return;
      if (res.data !== me.id) {
        setRows((r) => patched(r, { [issue.id]: { holder: res.data ?? null } }));
        toast(`${nameOf(res.data)} took it a moment ago`);
      } else said(`${issue.student_name} is yours`, [issue.id], was);
    },
    async pass(issue: Issue, to: string | null) {
      const was = before([issue.id]);
      const res = await act({ [issue.id]: { holder: to, later_until: null } }, () => api.pass({ id: issue.id, to }));
      if (res.ok) said(to ? `${issue.student_name} is with ${to === me.id ? "you" : nameOf(to)}` : `${issue.student_name} waits for anyone`, [issue.id], was);
    },
  };
}
export type Issues = ReturnType<typeof useIssues>;
