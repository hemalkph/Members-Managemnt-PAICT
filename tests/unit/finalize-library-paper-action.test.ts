import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, test, vi } from "vitest";

const getActionContext = vi.fn();
const rpc = vi.fn();
vi.mock("@/lib/auth", () => ({
  getActionContext: (...a: unknown[]) => getActionContext(...a),
  NOT_ALLOWED: "not allowed",
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { finalizeLibraryPaperAction } = await import("@/lib/actions/papers");

const PAPER = randomUUID();
const FILE = randomUUID();

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: null, error: null });
  getActionContext.mockReset().mockResolvedValue({ supabase: { rpc } });
});

// Reviewers may not have Papers access, so this asks only for a signed-in member;
// the database decides who may finalize.
describe("finalize library paper action", () => {
  test("checks the input, then calls the database", async () => {
    expect((await finalizeLibraryPaperAction({ paper_id: PAPER, medium: "ta" as "si", file_id: FILE })).ok).toBe(false);
    expect((await finalizeLibraryPaperAction({ paper_id: "x", medium: "si", file_id: FILE })).ok).toBe(false);
    expect((await finalizeLibraryPaperAction({ paper_id: PAPER, medium: "si", file_id: "" })).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(await finalizeLibraryPaperAction({ paper_id: PAPER, medium: "en", file_id: FILE })).toEqual({
      ok: true,
      message: "Final English paper saved",
    });
    expect(rpc).toHaveBeenCalledWith("finalize_library_paper", { p_paper: PAPER, p_medium: "en", p_file: FILE });
    expect(getActionContext).toHaveBeenCalledWith();
  });

  test("a database refusal comes back as an error", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "Only the sinhala reviewer can choose" } });
    expect((await finalizeLibraryPaperAction({ paper_id: PAPER, medium: "si", file_id: FILE })).ok).toBe(false);
  });

  test("signed out is refused", async () => {
    getActionContext.mockResolvedValue(null);
    expect(await finalizeLibraryPaperAction({ paper_id: PAPER, medium: "si", file_id: FILE })).toEqual({
      ok: false,
      error: "not allowed",
    });
  });
});
