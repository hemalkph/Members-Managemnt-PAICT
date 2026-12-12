// Sends the waiting marks in the background: 400 ms after the last key, one request at a time,
// and again after a pause when there is no connection.

import {
  discard,
  fail,
  loadBox,
  queue,
  resolve,
  retry,
  saveBox,
  settle,
  take,
  unsentCount,
  type Edit,
  type Outbox,
} from "@/lib/marks/outbox";
import type { SaveResult } from "@/lib/marks/types";

const QUIET_MS = 400;
const PAUSES_MS = [2000, 4000, 8000, 16_000, 30_000];

/** again: false means the same request would be turned down again, so a person has to look. */
export type Answer = { ok: true; results: SaveResult[] } | { ok: false; again: boolean; error: string };
/** Throws when there is no connection. */
export type Post = (edits: Edit[]) => Promise<Answer>;

export type SenderState = {
  box: Outbox;
  unsent: number;
  /** "offline", or what the server said. null while all is well. */
  problem: string | null;
  /** When the first failed try was, for the line about the connection. */
  since: number | null;
  /** false when the device refuses to keep the marks, so they live only in this tab. */
  stored: boolean;
};
export type Sender = ReturnType<typeof createSender>;

export function createSender({
  store,
  name,
  post,
  onAnswer,
}: {
  store: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  name: string;
  post: Post;
  onAnswer: (results: SaveResult[], sent: Edit[]) => void;
}) {
  const first = loadBox(store, name);
  let state: SenderState = { box: first, unsent: unsentCount(first), problem: null, since: null, stored: true };
  /** Every mark this tab has touched, so it never removes one that another tab is holding. */
  const mine = new Set(keysOf(first));
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;
  let fails = 0;
  let stopped = false;

  function set(next: Partial<SenderState>) {
    state = { ...state, ...next };
    if (next.box) {
      keysOf(next.box).forEach((k) => mine.add(k));
      state.unsent = unsentCount(state.box);
      state.stored = saveBox(store, name, state.box, mine);
    }
    listeners.forEach((l) => l());
  }

  function plan(ms: number) {
    clearTimeout(timer);
    timer = setTimeout(() => void run(), ms);
  }

  async function send() {
    const box = take(state.box);
    const sent = Object.values(box.sending);
    if (!sent.length) return;
    set({ box });
    const answer = await post(sent).catch((): Answer => ({ ok: false, again: true, error: "offline" }));
    if (answer.ok || !answer.again) {
      const results = answer.ok ? answer.results : sent.map((e) => refusal(e, answer.error));
      // A mark the answer left out is sent again, after a pause.
      fails = results.length < sent.length ? fails + 1 : 0;
      // The rows first, so a mark never jumps back to the old one for a moment.
      if (answer.ok) onAnswer(results, sent);
      set({ box: settle(state.box, results), problem: null, since: null });
    } else {
      fails++;
      set({ box: fail(state.box), problem: answer.error, since: state.since ?? Date.now() });
    }
  }

  function run(): Promise<void> {
    clearTimeout(timer);
    running ??= send().finally(() => {
      running = null;
      if (!stopped && Object.keys(state.box.waiting).length) plan(fails ? PAUSES_MS[Math.min(fails, PAUSES_MS.length) - 1] : 0);
    });
    return running;
  }

  /** The connection or the page is back: try now. */
  function wake() {
    if (Object.keys(state.box.waiting).length) void run();
  }

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    add(edit: Edit) {
      set({ box: queue(state.box, edit) });
      // While the connection is down the next try is already planned.
      if (!running && !fails) plan(QUIET_MS);
    },
    wake,
    start() {
      stopped = false;
      wake();
    },
    /** The desk closes: one last try. What is left waits on the device for the next visit. */
    stop() {
      stopped = true;
      clearTimeout(timer);
      wake();
    },
    /** Send now. Gives how many are still not sent. */
    async flush() {
      if (running) await running;
      while (Object.keys(state.box.waiting).length) {
        await run();
        if (fails) break;
      }
      return state.unsent;
    },
    resolve(key: string, keep: "mine" | "theirs") {
      set({ box: resolve(state.box, key, keep) });
      if (!running) plan(0);
    },
    retry(key: string) {
      set({ box: retry(state.box, key) });
      if (!running) plan(0);
    },
    discard: (key: string) => set({ box: discard(state.box, key) }),
  };
}

const keysOf = (box: Outbox) => [box.waiting, box.sending, box.clashes, box.refused].flatMap((p) => Object.keys(p));

const refusal = (e: Edit, reason: string): SaveResult => ({
  studentId: e.studentId,
  partId: e.partId,
  sheetId: null,
  status: e.status,
  marks: e.marks,
  version: e.version,
  result: "refused",
  reason,
  byName: null,
});
