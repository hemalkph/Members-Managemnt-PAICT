import { NextRequest } from "next/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

let result: { data: unknown; error: unknown } = { data: null, error: null };
const rpc = vi.fn(() => ({ maybeSingle: async () => result }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc }) }));

const { GET } = await import("@/app/receipt/[token]/image/route");

const TOKEN = "3f2b8c1e-9a4d-4c6b-8e2f-1a2b3c4d5e6f";
const row = {
  first_name: "Kasun",
  month: "2026-10-01",
  payslip_no: "PS-2026-10-014",
  salary_amount: 15000,
  work_amount: 9500,
  approved_items: 7,
  total_amount: 24500,
  paid_on: "2026-11-25",
  payment_reference: "BOC transfer 4581",
};

const get = (token: string) =>
  GET(new NextRequest(`http://localhost/receipt/${token}/image`), {
    params: Promise.resolve({ token }),
  } as RouteContext<"/receipt/[token]/image">);

const isPng = async (res: Response) => {
  const bytes = new Uint8Array(await res.arrayBuffer());
  return Array.from(bytes.slice(0, 4)).join(",") === "137,80,78,71";
};

beforeEach(() => {
  rpc.mockClear();
  result = { data: null, error: null };
});

describe("GET /receipt/[token]/image", () => {
  test("bad token → 404", async () => {
    expect((await get("abc")).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("void → 404", async () => {
    expect((await get(TOKEN)).status).toBe(404);
  });

  test("database error → 503", async () => {
    result = { data: null, error: { message: "timeout" } };
    expect((await get(TOKEN)).status).toBe(503);
  });

  test("paid → PNG", async () => {
    result = { data: row, error: null };
    const res = await get(TOKEN);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
    expect(res.headers.get("content-disposition")).toBe('inline; filename="PAICT-receipt-PS-2026-10-014.png"');
    expect(await isPng(res)).toBe(true);
  }, 20_000);

  test("unusual text still renders", async () => {
    result = { data: { ...row, payslip_no: "PS-2026/10#14", payment_reference: "x".repeat(100) }, error: null };
    const res = await get(TOKEN);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe('inline; filename="PAICT-receipt-PS-2026-10-14.png"');
    expect(await isPng(res)).toBe(true);
  }, 20_000);
});
