"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { attempt, type ActionResult } from "@/lib/core/action-result";
import { normalizeWaPhone } from "@/lib/fees/phone";
import { doneMessage, issueText, showPhone, ticketMessage } from "@/lib/issues/rules";
import { KIND, STATUS, type Issue, type IssueField, type IssueKind, type IssuesSetup, type IssueStatus } from "@/lib/issues/types";
import type { Here, IssuesApi, Live } from "./api";
import { Tell } from "./ui";

type Rows = Record<string, Issue>;
type Change = Record<string, Partial<Issue>>;
const TOAST_BUTTON =
  "hover:bg-foreground/10 focus-visible:ring-ring/50 h-8 rounded-md px-2 text-xs font-medium outline-none transition-colors focus-visible:ring-2 sm:h-7";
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
  const issues = useMemo(() => Object.values(all).filter((i) => !i.removed_at), [all]);

  const changed = useEffectEvent((incoming: Issue[]) => {
    // Whether the ID fits the name is only known to the server.
    if (incoming.some((i) => i.from_student && !rows[i.id])) router.refresh();
    setRows((old) => {
      const out = { ...old };
      for (const i of incoming) if (!out[i.id] || Date.parse(i.updated_at) >= Date.parse(out[i.id].updated_at || "1970")) out[i.id] = i;
      return out;
    });
  });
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

  const nameOf = (id: string | null) => (id === me.id ? "you" : (setup.team.find((t) => t.id === id)?.name.split(" ")[0] ?? "someone"));

  /** Says what happened, with one press to take it back. */
  function said(message: string, id: string | string[], was: Change, more?: ReactNode) {
    const undo = () => {
      toast.dismiss(key);
      void act(was, () => api.undo({ ids: [id].flat() }), Boolean).then((res) => {
        if (res.ok && !res.data) toast("Someone worked on it after you, so it stays as it is");
      });
    };
    const key = toast(
      <div className="grid gap-1">
        <p className="tabular-nums">{message}</p>
        <div className="-ml-2 flex flex-wrap items-center gap-1">
          {more}
          <button type="button" className={TOAST_BUTTON} onClick={undo}>
            Undo
          </button>
        </div>
      </div>,
      { duration: more || Array.isArray(id) ? 15000 : 7000 },
    );
  }

  /** The rest of "27MRISS-00149 ...". */
  const now = (field: IssueField, value: string | null) => {
    if (field === "holder") return value ? `is with ${nameOf(value)}` : "is for anyone";
    if (!value) return `has no ${field === "waybill" ? "waybill" : field === "phone" ? "number" : "student ID"}`;
    if (field === "status") return `is ${STATUS[value as IssueStatus]}`;
    if (field === "kind") return `is ${KIND[value as IssueKind].label}`;
    return field === "waybill" ? `has waybill ${value}` : field === "phone" ? `has ${showPhone(value)}` : `has student ID ${value}`;
  };

  const before = (...ids: string[]): Change => Object.fromEntries(ids.filter((id) => all[id]).map((id) => [id, all[id]]));

  return {
    issues,
    all,
    here,
    steps,
    look,
    act,
    said,
    before,
    nameOf,
    /** The row is on screen before the server has it. The answer is the ticket number, or null when it was not saved. */
    async add(issue: Issue, call: () => Promise<ActionResult<string | null>>): Promise<boolean> {
      setRows((r) => ({ ...r, [issue.id]: issue }));
      const res = await act({}, call);
      const ticket = (res.ok && res.data) || null;
      setRows((r) => {
        if (ticket) return patched(r, { [issue.id]: { ticket } });
        return Object.fromEntries(Object.entries(r).filter(([id]) => id !== issue.id));
      });
      if (!ticket) return false;
      const message = ticketMessage({ ...issue, ticket });
      said(`Saved as ${ticket}`, issue.id, { [issue.id]: { removed_at: issue.created_at } }, <Tell phone={issue.phone} message={message} />);
      return true;
    },
    /** Changes one cell. When somebody else changed it a moment before, their value stays and we say so. */
    async set(issue: Issue, field: IssueField, to: string | null): Promise<boolean> {
      const from = issue[field];
      if (from === to) return true;
      const was = before(issue.id);
      // The database does the same: working on it or finishing it with nobody's name on it puts mine there.
      const mine = field === "status" && (to === "in_progress" || to === "resolved") && !issue.holder ? { holder: me.id } : {};
      const solved = field === "status" ? (to === "resolved" ? { solved_by: me.id, solved_at: new Date().toISOString() } : { solved_by: null, solved_at: null }) : {};
      const res = await act({ [issue.id]: { [field]: to, ...mine, ...solved } }, () => api.set({ id: issue.id, field, from, to }), (r) => Boolean(r?.saved));
      if (!res.ok || !res.data) return false;
      const { saved, value, by, student } = res.data;
      if (!saved) {
        setRows((r) => patched(r, { [issue.id]: { [field]: value } }));
        toast(`${by?.split(" ")[0] ?? "Someone"} changed it a moment ago. ${issue.ticket} ${now(field, value)}`);
        return false;
      }
      const done = field === "status" && to === "resolved";
      const whose = student && student.toLowerCase() !== issue.student_name.toLowerCase() ? `, who is ${student} in our records` : "";
      said(
        `${issue.ticket} ${now(field, to)}${whose}`,
        issue.id,
        was,
        done && <Tell phone={issue.phone} message={doneMessage(issue, setup.help.url)} />,
      );
      return true;
    },
    /** Only the person who wrote an issue down corrects its words; a main admin does it for the rows of the sheet. */
    mayWrite: (i: Issue) => i.status !== "resolved" && (i.created_by === me.id || (i.created_by === null && setup.role === "owner")),
    async write(issue: Issue, part: Partial<Pick<Issue, "student_name" | "phone" | "exam_year" | "kind" | "details">>): Promise<boolean> {
      const next = { ...issue, details: issueText(issue), ...part };
      const res = await act({ [issue.id]: { ...part, tutes: [] } }, () =>
        api.edit({ id: issue.id, name: next.student_name, phone: next.phone ?? "", year: next.exam_year, kind: next.kind, details: next.details }),
      );
      return res.ok;
    },
    async setPhone(issue: Issue, typed: string): Promise<boolean> {
      const phone = normalizeWaPhone(typed);
      if (phone) return this.set(issue, "phone", phone);
      toast.error("Check the WhatsApp number, for example 0771234567");
      return false;
    },
    async note(id: string, body: string): Promise<boolean> {
      const res = await act({ [id]: { last_note: body, last_note_by: me.name } }, () => api.note({ id, body, request: crypto.randomUUID() }));
      return res.ok;
    },
  };
}
export type Issues = ReturnType<typeof useIssues>;
