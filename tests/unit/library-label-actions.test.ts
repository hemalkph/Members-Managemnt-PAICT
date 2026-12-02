import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test, vi } from "vitest";

const getActionContext = vi.fn();
vi.mock("@/lib/auth", () => ({
  getActionContext: (...a: unknown[]) => getActionContext(...a),
  NOT_ALLOWED: "not allowed",
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { deleteLibraryLabelAction, saveLibraryLabelAction } = await import("@/lib/actions/papers");

beforeEach(() => getActionContext.mockReset());

// Labels are admin-only in the database (RLS and is_admin()), so the actions must ask
// for an admin too: Papers page access alone is open to members.
describe("library label actions", () => {
  test("save asks for an admin with Papers edit access", async () => {
    getActionContext.mockResolvedValue(null);
    const result = await saveLibraryLabelAction({ id: null, name: "Print", message: "Hi", notice: "", roles: [] });
    expect(result).toEqual({ ok: false, error: "not allowed" });
    expect(getActionContext).toHaveBeenCalledWith({ admin: true, page: "papers", edit: true });
  });

  test("delete asks for an admin with Papers edit access", async () => {
    getActionContext.mockResolvedValue(null);
    expect(await deleteLibraryLabelAction(randomUUID())).toEqual({ ok: false, error: "not allowed" });
    expect(getActionContext).toHaveBeenCalledWith({ admin: true, page: "papers", edit: true });
  });
});
