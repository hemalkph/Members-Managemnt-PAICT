"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { withDrafts, type CallBoard, type CallCard, type CallDraft, type CallFix, type CallHistoryRow } from "@/lib/al-results/calls";
import type { AlCallsRequest } from "@/lib/core/validation";

const REFRESH_MS = 20_000;
const TIMEOUT_MS = 15_000;
const TYPING_MS = 800;
const DEVICE_KEY = "al-calls-device";
const CALLER_KEY = "al-calls-caller";

// Storage can be blocked. Then the list still works, but forgets the name and unsent calls on a reload.
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}
function readDrafts(key: string): CallDraft[] {
  try {
    const saved: unknown = JSON.parse(read(key) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}
function deviceId(key: string): string {
  const known = read(key);
  if (known) return known;
  const id = crypto.randomUUID();
  write(key, id);
  return id;
}

/** The signed-in person. Without one, this is the no-login progress page. */
export type CallsMember = { id: string; name: string; canEdit: boolean };

type Answer =
  | { ok: true; board: CallBoard | null; card?: CallCard; history?: CallHistoryRow[] }
  | { ok: false; again: boolean; error: string };
type WithoutDevice<T> = T extends unknown ? Omit<T, "device"> : never;

async function ask(batch: string, member: boolean, body: AlCallsRequest): Promise<Answer> {
  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const url = member ? `/api/al-results/calls/${batch}` : `/al-results/progress/${batch}/calls`;
    const res = await (member && body.op === "board"
      ? // A GET, so a page left open still signs out after a while.
        fetch(url, { headers: { "x-calls-device": body.device }, cache: "no-store", signal })
      : fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          // Still arrives when the phone app takes over the screen right after the tap.
          keepalive: true,
          signal,
        }));
    const data = await res.json().catch(() => null);
    if (res.ok && data) return { ok: true, ...data };
    if (res.status === 401) return { ok: false, again: true, error: "You are signed out, so sign in again" };
    return { ok: false, again: res.status !== 400, error: (res.status === 400 && data?.error) || "No connection right now" };
  } catch {
    return { ok: false, again: true, error: "No connection right now" };
  }
}

/**
 * The calls of one batch: what the server has, with this browser's unsent calls laid over it.
 * `batch` is the progress link's token, or the batch id for a signed-in member.
 */
export function useCalls(batch: string, member?: CallsMember) {
  const signedIn = Boolean(member);
  // People sharing a computer never send or change each other's calls.
  const own = member ? `:${member.id}` : "";
  const draftsKey = `al-calls:${batch}${own}`;
  const [device] = useState(() => deviceId(DEVICE_KEY + own));
  const [caller, setCallerState] = useState(() => member?.name ?? read(CALLER_KEY) ?? "");
  const [board, setBoard] = useState<CallBoard | null>(null);
  const [drafts, setDraftsState] = useState(() => readDrafts(draftsKey));
  const [problem, setProblem] = useState<string | null>(null);

  const draftsNow = useRef(drafts);
  const callerNow = useRef(caller);
  const sending = useRef(new Set<string>());
  const typing = useRef(0);
  const asked = useRef(0);
  const drawn = useRef(0);

  const setCaller = useCallback((name: string) => {
    callerNow.current = name;
    write(CALLER_KEY, name);
    setCallerState(name);
  }, []);

  const setDrafts = useCallback(
    (next: CallDraft[]) => {
      draftsNow.current = next;
      write(draftsKey, JSON.stringify(next));
      setDraftsState(next);
    },
    [draftsKey],
  );

  const request = useCallback(
    async (body: WithoutDevice<AlCallsRequest>) => {
      const turn = ++asked.current;
      const answer = await ask(batch, signedIn, { ...body, device } as AlCallsRequest);
      // A slow older answer never replaces a newer list.
      if (answer.ok && answer.board && turn > drawn.current) {
        drawn.current = turn;
        setBoard(answer.board);
      }
      return answer;
    },
    [batch, signedIn, device],
  );

  const send = useCallback(
    async (id: string) => {
      if (sending.current.has(id)) return;
      sending.current.add(id);
      try {
        for (;;) {
          const draft = draftsNow.current.find((d) => d.id === id);
          if (!draft) return;
          const answer = await request({
            op: "save",
            caller: callerNow.current,
            id,
            student: draft.studentId,
            kind: draft.kind,
            ageSeconds: Math.max(0, Math.round((Date.now() - draft.startedAt) / 1000)),
            outcome: draft.outcome,
            callBackAt: draft.callBackAt,
            note: draft.note,
            undone: draft.undone,
          });
          if (!answer.ok && answer.again) {
            setProblem(answer.error);
            return;
          }
          if (answer.ok) setProblem(null);
          else toast.error(answer.error);
          // Changed while it was on its way: send the newer one too.
          if (draftsNow.current.find((d) => d.id === id) === draft) {
            setDrafts(draftsNow.current.filter((d) => d.id !== id));
            return;
          }
        }
      } finally {
        sending.current.delete(id);
      }
    },
    [request, setDrafts],
  );

  const sendAll = useCallback(() => {
    for (const d of draftsNow.current) void send(d.id);
  }, [send]);

  /** Kept on this device at once, and sent until the server has it. While typing, sending waits for a pause. */
  const save = useCallback(
    (draft: CallDraft, stillTyping = false) => {
      setDrafts([...draftsNow.current.filter((d) => d.id !== draft.id), draft]);
      window.clearTimeout(typing.current);
      if (stillTyping) typing.current = window.setTimeout(sendAll, TYPING_MS);
      else sendAll();
    },
    [sendAll, setDrafts],
  );

  useEffect(() => {
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      sendAll();
      const answer = await request({ op: "board" });
      setProblem(answer.ok ? null : answer.error);
    };
    void refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [request, sendAll]);

  const rows = useMemo(() => withDrafts(board?.rows ?? [], drafts, caller), [board, drafts, caller]);

  return {
    board,
    rows,
    caller,
    setCaller,
    save,
    unsent: drafts.length,
    problem,
    open: useCallback((student: string) => request({ op: "open", caller: callerNow.current, student }), [request]),
    release: useCallback((student: string) => request({ op: "release", student }), [request]),
    saveDetails: useCallback(
      (student: string, details: { publishOk: boolean | null; photoReceived: boolean }) =>
        request({ op: "details", caller: callerNow.current, student, ...details }),
      [request],
    ),
    fix: useCallback(
      (student: string, { callId, ...changes }: CallFix) => request({ op: "fix", student, call: callId, ...changes }),
      [request],
    ),
  };
}
