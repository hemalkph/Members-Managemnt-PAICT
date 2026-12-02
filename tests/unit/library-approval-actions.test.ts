import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test, vi } from "vitest";

const getActionContext = vi.fn();
const rpc = vi.fn();
vi.mock("@/lib/auth", () => ({
  getActionContext: (...a: unknown[]) => getActionContext(...a),
  NOT_ALLOWED: "not allowed",
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { approveLibraryFileAction, setLibraryFileAction } = await import("@/lib/actions/papers");

const PAPER = randomUUID();
const FILE = randomUUID();

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: null, error: null });
  getActionContext.mockReset().mockResolvedValue({ supabase: { rpc } });
});

// Type setters and reviewers may not have Papers access, so these ask only for a
// signed-in member; the database decides who may choose and approve.
describe("library approval actions", () => {
  test("choosing checks the input, then calls the database", async () => {
    expect((await setLibraryFileAction({ paper_id: PAPER, medium: "ta" as "si", file_id: FILE })).ok).toBe(false);
    expect((await setLibraryFileAction({ paper_id: "x", medium: "si", file_id: FILE })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect((await setLibraryFileAction({ paper_id: PAPER, medium: "si", file_id: FILE })).ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("set_library_file", { p_paper: PAPER, p_medium: "si", p_file: FILE });
    expect(getActionContext).toHaveBeenCalledWith();
  });

  test("clearing sends a null file", async () => {
    await setLibraryFileAction({ paper_id: PAPER, medium: "en", file_id: null });
    expect(rpc).toHaveBeenCalledWith("set_library_file", { p_paper: PAPER, p_medium: "en", p_file: null });
  });

  test("approving checks the input, then calls the database", async () => {
    expect((await approveLibraryFileAction({ paper_id: PAPER, medium: "x" as "si" })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect((await approveLibraryFileAction({ paper_id: PAPER, medium: "en" })).ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith("approve_library_file", { p_paper: PAPER, p_medium: "en" });
  });

  test("signed out is refused", async () => {
    getActionContext.mockResolvedValue(null);
    expect(await approveLibraryFileAction({ paper_id: PAPER, medium: "si" })).toEqual({ ok: false, error: "not allowed" });
  });
});
