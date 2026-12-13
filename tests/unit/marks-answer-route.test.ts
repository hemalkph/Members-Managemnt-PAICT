import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, expect, test, vi } from "vitest";

const getActionContext = vi.fn();
vi.mock("@/lib/auth", () => ({ getActionContext: (...a: unknown[]) => getActionContext(...a), NOT_ALLOWED: "not allowed" }));
vi.mock("server-only", () => ({}));
const fetchAnswerFile = vi.fn();
vi.mock("@/lib/marks/online-fetch", () => ({ fetchAnswerFile: (...a: unknown[]) => fetchAnswerFile(...a) }));

const { GET } = await import("@/app/api/marks/answer/[sheet]/[part]/route");

const sasip = randomUUID();
const online = randomUUID();
const me = randomUUID();
const answer = { file_id: "fileAAAAAAAAAAAA", mark_sheets: { centre_id: online } };
const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: answer }) };
const rpc = vi.fn();
const person = (page_access: object) => ({ supabase: { from: () => chain, rpc }, profile: { id: me, is_admin: false, is_main_admin: false, page_access } });
const get = (sheet: string = randomUUID(), part: string = randomUUID()) =>
  GET(new NextRequest("http://localhost/x"), { params: Promise.resolve({ sheet, part }) } as never);

beforeEach(() => {
  getActionContext.mockReset();
  fetchAnswerFile.mockReset().mockResolvedValue({ body: new Blob(["%PDF"]).stream(), type: "application/pdf", size: 4 });
});

test("a marker of the Online hall sees the answer, a marker of another hall does not", async () => {
  getActionContext.mockResolvedValue(person({ marks: "edit" }));
  rpc.mockResolvedValue({ data: [{ user_id: me, halls: [online] }] });
  const ok = await get();
  expect([ok.status, ok.headers.get("content-type")]).toEqual([200, "application/pdf"]);
  rpc.mockResolvedValue({ data: [{ user_id: me, halls: [sasip] }] });
  expect((await get()).status).toBe(403);
});

test("an address that is not an answer, or a file the app can't reach", async () => {
  getActionContext.mockResolvedValue(person({ student_details: "edit", marks: "view" }));
  expect((await get("x", "y")).status).toBe(404);
  fetchAnswerFile.mockResolvedValue(null);
  const res = await get();
  expect([res.status, (await res.json()).drive]).toEqual([404, "https://drive.google.com/file/d/fileAAAAAAAAAAAA/view"]);
});

test("someone without the Marks desk is refused", async () => {
  getActionContext.mockResolvedValue(null);
  expect((await get()).status).toBe(403);
});
