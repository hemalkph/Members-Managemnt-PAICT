import { NextRequest } from "next/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const getActionContext = vi.fn();
vi.mock("@/lib/auth", () => ({ getActionContext: (...a: unknown[]) => getActionContext(...a) }));
vi.mock("server-only", () => ({}));

const { GET } = await import("@/app/files/links/[submissionId]/route");

const ID = "3f2b8c1e-9a4d-4c6b-8e2f-1a2b3c4d5e6f";
const get = (id: string) =>
  GET(new NextRequest(`http://localhost/files/links/${id}`), {
    params: Promise.resolve({ submissionId: id }),
  } as RouteContext<"/files/links/[submissionId]">);

const createSignedUrls = vi.fn();
function signedIn(rows: { id: string; storage_path: string; file_name: string }[]) {
  const eq = vi.fn().mockResolvedValue({ data: rows, error: null });
  const select = vi.fn(() => ({ eq }));
  createSignedUrls.mockResolvedValue({
    data: rows.map((r) => ({ path: r.storage_path, signedUrl: `https://s.test/${r.storage_path}?t=1`, error: null })),
    error: null,
  });
  getActionContext.mockResolvedValue({
    supabase: { from: vi.fn(() => ({ select })), storage: { from: vi.fn(() => ({ createSignedUrls })) } },
  });
  return { eq };
}

beforeEach(() => {
  getActionContext.mockReset();
  createSignedUrls.mockReset();
});

describe("GET /files/links/[submissionId]", () => {
  test("bad id is not found", async () => {
    expect((await get("abc")).status).toBe(404);
  });

  test("signed out gets 401", async () => {
    getActionContext.mockResolvedValue(null);
    expect((await get(ID)).status).toBe(401);
  });

  test("signs every file of the item in one call and lets the browser reuse it", async () => {
    const { eq } = signedIn([
      { id: "f1", storage_path: "a.png", file_name: "Scan.png" },
      { id: "f2", storage_path: "b.pdf", file_name: "Paper.pdf" },
      { id: "f3", storage_path: "c.docx", file_name: "Notes.docx" },
    ]);
    const res = await get(ID);
    expect(eq).toHaveBeenCalledWith("submission_id", ID);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls).toHaveBeenCalledWith(["a.png", "b.pdf", "c.docx"], 60);
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=50");
    const body = await res.json();
    expect(body.files.map((f: { id: string; kind: string }) => [f.id, f.kind])).toEqual([
      ["f1", "image"],
      ["f2", "pdf"],
      ["f3", "file"],
    ]);
    expect(body.files[0].url).toBe("https://s.test/a.png?t=1");
    expect(typeof body.expiresAt).toBe("number");
  });

  test("no files means an empty list and no signing", async () => {
    signedIn([]);
    const res = await get(ID);
    expect((await res.json()).files).toEqual([]);
    expect(createSignedUrls).not.toHaveBeenCalled();
  });
});
