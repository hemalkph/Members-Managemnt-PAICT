import { NextRequest } from "next/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const getActionContext = vi.fn();
const revalidatePath = vi.fn();
vi.mock("@/lib/auth", () => ({ getActionContext: (...a: unknown[]) => getActionContext(...a) }));
vi.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }));

const { POST } = await import("@/app/api/receipts/sent/route");

const TOKEN = "3f2b8c1e-9a4d-4c6b-8e2f-1a2b3c4d5e6f";
const SITE = "http://localhost";

const request = (body: unknown, origin: string | null = SITE, host = "localhost") =>
  new NextRequest(`${SITE}/api/receipts/sent`, {
    method: "POST",
    headers: { "content-type": "application/json", host, ...(origin ? { origin } : {}) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const withRpc = (result: { data: unknown; error: unknown }) => {
  const rpc = vi.fn().mockResolvedValue(result);
  getActionContext.mockResolvedValue({ supabase: { rpc } });
  return rpc;
};

beforeEach(() => {
  getActionContext.mockReset();
  revalidatePath.mockReset();
});

describe("POST /api/receipts/sent", () => {
  test("rejects another site", async () => {
    const res = await POST(request({ id: TOKEN }, "https://evil.example"));
    expect(res.status).toBe(403);
    expect(getActionContext).not.toHaveBeenCalled();
  });

  test("rejects a request with no origin", async () => {
    const res = await POST(request({ id: TOKEN }, null));
    expect(res.status).toBe(403);
    expect(getActionContext).not.toHaveBeenCalled();
  });

  test("accepts the site at any address it's served on (phone on the LAN, behind a proxy)", async () => {
    withRpc({ data: "2026-12-01T10:00:00+00:00", error: null });
    expect((await POST(request({ id: TOKEN }, "http://192.168.1.5:3000", "192.168.1.5:3000"))).status).toBe(200);
  });

  test("rejects a request whose origin doesn't match the host it was sent to", async () => {
    expect((await POST(request({ id: TOKEN }, "http://192.168.1.5:3000", "evil.example"))).status).toBe(403);
    expect(getActionContext).not.toHaveBeenCalled();
  });

  test("rejects non-main admins", async () => {
    getActionContext.mockResolvedValue(null);
    const res = await POST(request({ id: TOKEN }));
    expect(res.status).toBe(403);
    expect(getActionContext).toHaveBeenCalledWith({ mainAdmin: true });
  });

  test("rejects a bad id", async () => {
    const rpc = withRpc({ data: null, error: null });
    expect((await POST(request({ id: "abc" }))).status).toBe(400);
    expect((await POST(request("not json"))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("records it", async () => {
    const rpc = withRpc({ data: "2026-12-01T10:00:00+00:00", error: null });
    const res = await POST(request({ id: TOKEN }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sentAt: "2026-12-01T10:00:00+00:00" });
    expect(rpc).toHaveBeenCalledWith("mark_receipt_sent", { p_id: TOKEN });
    expect(revalidatePath).toHaveBeenCalledWith("/admin/payments");
  });

  test("database error", async () => {
    withRpc({ data: null, error: { code: "P0001", message: "This payslip isn't paid." } });
    const res = await POST(request({ id: TOKEN }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "This payslip isn't paid." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
