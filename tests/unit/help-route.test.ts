// What reaches the database from the public form, and what is stopped before it.
import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";

const { send, answerTicket, key } = vi.hoisted(() => ({ send: vi.fn(), answerTicket: vi.fn(), key: vi.fn() }));
vi.mock("@/lib/help/server", () => ({ sendReport: send, answerTicket }));
vi.mock("@/lib/supabase/admin", () => ({ hasServiceRoleKey: key }));

import { POST } from "@/app/api/help/route";
import { POST as ANSWER } from "@/app/api/help/[link]/route";

const LINK = "3f2b8c1e-9a4d-4c6b-8e2f-1a2b3c4d5e6f";
const REPORT = { id: LINK, year: 2027, name: " Kavindu Example ", phone: "077 099 0012", student_no: "", kind: "tute", details: "November tute", other: false };
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3];
const post = (report: unknown, photo?: number[], headers = {}) => {
  const body = new FormData();
  body.set("report", typeof report === "string" ? report : JSON.stringify(report));
  if (photo) body.set("photo", new File([new Uint8Array(photo)], "x.jpg", { type: "image/jpeg" }));
  return POST(new NextRequest("https://help.example/api/help", { method: "POST", body, headers: { "x-real-ip": "203.0.113.9", ...headers } }));
};

beforeEach(() => {
  send.mockReset().mockResolvedValue({ ticket: "27MRISS-00190", link: LINK, photo: true });
  answerTicket.mockReset().mockResolvedValue(true);
  key.mockReturnValue(true);
});

test("a good report goes on, cleaned, with its photo and the sender's address", async () => {
  const res = await post(REPORT, JPEG, { "x-forwarded-for": "198.51.100.1" });
  expect(await res.json()).toEqual({ ticket: "27MRISS-00190", link: LINK, photo: true });
  const [report, photo, address] = send.mock.calls[0];
  expect(report).toMatchObject({ name: "Kavindu Example", phone: "94770990012", kind: "tute" });
  expect([...photo]).toEqual(JPEG);
  expect(address).toBe("203.0.113.9");
});

test.each([
  ["no number", { ...REPORT, phone: "" }],
  ["a bad number", { ...REPORT, phone: "077" }],
  ["no words", { ...REPORT, details: "  " }],
  ["too many words", { ...REPORT, details: "x".repeat(1001) }],
  ["our own category", { ...REPORT, kind: "returned" }],
  ["an odd ID", { ...REPORT, student_no: "99-01" }],
  ["an odd year", { ...REPORT, year: 1999 }],
  ["no id", { ...REPORT, id: "1" }],
])("%s is stopped", async (_, report) => {
  expect((await post(report)).status).toBe(400);
  expect(send).not.toHaveBeenCalled();
});

test("only a small JPEG is a photo, and nonsense is an answer, not a crash", async () => {
  expect((await post(REPORT, [0x3c, 0x73, 0x76, 0x67])).status).toBe(400);
  expect((await post(REPORT, [...JPEG, ...new Array(1_500_000).fill(0)])).status).toBe(400);
  expect((await post(REPORT, JPEG, { "content-length": "9000000" })).status).toBe(413);
  expect((await post("not json")).status).toBe(400);
  expect(send).not.toHaveBeenCalled();
});

test("without the server's key the form is closed", async () => {
  key.mockReturnValue(false);
  expect(await (await post(REPORT)).json()).toEqual({ stop: "closed" });
});

test("a ticket takes stars or a new message, and nothing else", async () => {
  const answer = (body: unknown, link = LINK) =>
    ANSWER(new NextRequest(`https://help.example/api/help/${link}`, { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ link }) });
  expect((await answer({ stars: 5 })).status).toBe(200);
  expect((await answer({ again: " still wrong " })).status).toBe(200);
  expect(answerTicket.mock.calls).toEqual([[LINK, { stars: 5 }], [LINK, { again: "still wrong" }]]);
  for (const bad of [{ stars: 6 }, { stars: 2.5 }, { again: " " }, { status: "resolved" }, null]) expect((await answer(bad)).status).toBe(400);
  expect((await answer({ stars: 5 }, "27MRISS-00190")).status).toBe(400);
  expect(answerTicket).toHaveBeenCalledTimes(2);
});
