import { describe, expect, test } from "vitest";
import { finalPickMedium, paperRoute } from "@/lib/papers";
import type { PaperStageName } from "@/lib/supabase/database.types";

const s = (stage: PaperStageName, status: "waiting" | "in_progress" | "done" | "skipped", position: number, ownerId: string | null = "u") => ({
  stage,
  status,
  position,
  ownerId,
});

describe("paperRoute", () => {
  const stages = [
    s("typeset_si", "done", 2),
    s("create_si", "done", 1),
    s("convert", "skipped", 3),
    s("review_si", "in_progress", 5),
    s("handover", "waiting", 7),
  ];

  test("counts only stages that aren't skipped, in order", () => {
    const r = paperRoute(stages, "review_si");
    expect(r.live.map((x) => x.stage)).toEqual(["create_si", "typeset_si", "review_si", "handover"]);
    expect(r).toMatchObject({ total: 4, done: 2, place: 3 });
    expect(r.now.map((x) => x.stage)).toEqual(["review_si"]);
  });

  test("a skipped or missing stage has no place", () => {
    expect(paperRoute(stages, "convert").place).toBe(0);
    expect(paperRoute(stages).place).toBe(0);
  });
});

describe("finalPickMedium", () => {
  test("reviews pick their own medium", () => {
    expect(finalPickMedium("review_si", [])).toBe("si");
    expect(finalPickMedium("review_en", [])).toBe("en");
  });

  test("type setting picks only when its review is skipped or unowned", () => {
    expect(finalPickMedium("typeset_si", [s("review_si", "waiting", 5)])).toBeNull();
    expect(finalPickMedium("typeset_si", [s("review_si", "skipped", 5)])).toBe("si");
    expect(finalPickMedium("typeset_en", [s("review_en", "waiting", 6, null)])).toBe("en");
  });

  test("other stages never pick", () => {
    expect(finalPickMedium("handover", [])).toBeNull();
    expect(finalPickMedium("create_si", [])).toBeNull();
    expect(finalPickMedium("scheme_en", [])).toBeNull();
  });
});
