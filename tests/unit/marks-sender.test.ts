import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createSender, type Post } from "@/lib/marks/sender";
import { boxName, keyOf, loadBox, type Edit } from "@/lib/marks/outbox";
import type { SaveResult } from "@/lib/marks/types";

const edit = (studentId: string, marks = 1): Edit => ({ studentId, partId: "p", status: "marked", marks, version: 0, centreId: null });
const saved = (edits: Edit[], over: Partial<SaveResult> = {}): SaveResult[] =>
  edits.map((e) => ({ studentId: e.studentId, partId: e.partId, sheetId: "s", status: e.status, marks: e.marks, version: e.version + 1, result: "saved", reason: null, byName: null, ...over }));

const store = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
};
const NAME = boxName("me", "exam");
const make = (post: Post, s = store()) => {
  const answers: SaveResult[][] = [];
  const sender = createSender({ store: s, name: NAME, post, onAnswer: (r) => answers.push(r) });
  return { sender, answers, s };
};
const ok: Post = async (edits) => ({ ok: true, results: saved(edits) });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test("waits until the marker stops typing, then sends everything once", async () => {
  const post = vi.fn(ok);
  const { sender, answers, s } = make(post);
  sender.add(edit("a", 3));
  await vi.advanceTimersByTimeAsync(300);
  sender.add(edit("a", 30));
  sender.add(edit("b", 4));
  expect(loadBox(s, NAME).waiting[keyOf("a", "p")].marks).toBe(30);
  await vi.advanceTimersByTimeAsync(399);
  expect(post).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(post.mock.calls.map(([e]) => e.map((x) => x.marks))).toEqual([[30, 4]]);
  expect(answers).toHaveLength(1);
  expect([sender.get().unsent, s.getItem(NAME)]).toEqual([0, null]);
});

test("never sends two batches at the same time", async () => {
  const waiting: (() => void)[] = [];
  const post = vi.fn<Post>((edits) => new Promise((done) => waiting.push(() => done({ ok: true, results: saved(edits) }))));
  const { sender } = make(post);
  sender.add(edit("a", 3));
  await vi.advanceTimersByTimeAsync(400);
  sender.add(edit("a", 30));
  await vi.advanceTimersByTimeAsync(5000);
  expect(post).toHaveBeenCalledTimes(1);
  waiting[0]();
  await vi.advanceTimersByTimeAsync(0);
  expect(post.mock.calls[1][0]).toMatchObject([{ marks: 30, version: 1 }]);
});

describe("no connection", () => {
  test("tries again after 2, 4, 8, 16, then every 30 seconds, and loses nothing", async () => {
    const post = vi.fn<Post>().mockRejectedValue(new TypeError("Failed to fetch"));
    const { sender, s } = make(post);
    sender.add(edit("a"));
    const at: number[] = [];
    const start = Date.now();
    post.mockImplementation(async () => { at.push(Date.now() - start); throw new TypeError("Failed to fetch"); });
    await vi.advanceTimersByTimeAsync(95_000);
    expect(at.map((t) => Math.round((t - 400) / 1000))).toEqual([0, 2, 6, 14, 30, 60, 90]);
    expect(sender.get()).toMatchObject({ unsent: 1, problem: "offline" });
    expect(Object.keys(loadBox(s, NAME).waiting)).toHaveLength(1);
  });

  test("sends at once when the connection is back", async () => {
    const post = vi.fn<Post>().mockRejectedValueOnce(new TypeError()).mockRejectedValueOnce(new TypeError()).mockImplementation(ok);
    const { sender } = make(post);
    sender.add(edit("a"));
    await vi.advanceTimersByTimeAsync(2500);
    expect(post).toHaveBeenCalledTimes(2);
    sender.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(sender.get()).toMatchObject({ unsent: 0, problem: null });
  });

  test("new marks typed meanwhile do not hurry the next try", async () => {
    const post = vi.fn<Post>().mockRejectedValue(new TypeError());
    const { sender } = make(post);
    sender.add(edit("a"));
    await vi.advanceTimersByTimeAsync(2400);
    expect(post).toHaveBeenCalledTimes(2);
    sender.add(edit("b"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(post).toHaveBeenCalledTimes(2);
  });
});

test("a whole batch the database turns down is kept for a person to look at, and not sent in a loop", async () => {
  const post = vi.fn<Post>().mockResolvedValue({ ok: false, again: false, error: "This exam is not open for marking." });
  const { sender } = make(post);
  sender.add(edit("a"));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(post).toHaveBeenCalledTimes(1);
  expect(sender.get().box.refused[keyOf("a", "p")].reason).toBe("This exam is not open for marking.");
});

test("a signed out marker keeps the marks", async () => {
  const { sender } = make(vi.fn<Post>().mockResolvedValue({ ok: false, again: true, error: "You are signed out" }));
  sender.add(edit("a"));
  await vi.advanceTimersByTimeAsync(1000);
  expect(sender.get()).toMatchObject({ unsent: 1, problem: "You are signed out" });
});

describe("flush", () => {
  test("sends now and says how many are left", async () => {
    const { sender } = make(ok);
    Array.from({ length: 201 }, (_, i) => sender.add(edit(`s${i}`)));
    const left = sender.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(await left).toBe(0);
  });

  test("gives up after one failed try", async () => {
    const { sender } = make(vi.fn<Post>().mockRejectedValue(new TypeError()));
    sender.add(edit("a"));
    expect(await sender.flush()).toBe(1);
  });
});

test("marks left on the device are sent when the desk opens again", async () => {
  const s = store();
  make(vi.fn<Post>().mockRejectedValue(new TypeError()), s).sender.add(edit("a", 9));
  const post = vi.fn(ok);
  const { sender } = make(post, s);
  sender.wake();
  await vi.advanceTimersByTimeAsync(0);
  expect(post.mock.calls[0][0]).toMatchObject([{ studentId: "a", marks: 9 }]);
});

test("leaving the desk sends once more and then stays quiet", async () => {
  const post = vi.fn<Post>().mockRejectedValue(new TypeError());
  const { sender, s } = make(post);
  sender.add(edit("a"));
  sender.stop();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(post).toHaveBeenCalledTimes(1);
  expect(Object.keys(loadBox(s, NAME).waiting)).toHaveLength(1);
});

test("a full or blocked device storage is reported, and the marks still go out", async () => {
  const { sender } = make(ok, { ...store(), setItem: () => { throw new Error("full"); } });
  sender.add(edit("a"));
  expect(sender.get().stored).toBe(false);
  await vi.advanceTimersByTimeAsync(400);
  expect(sender.get().unsent).toBe(0);
});
