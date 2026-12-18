import { describe, expect, it } from "vitest";
import { checkState, hallClash, sessionReadiness, type CheckContext, type CheckInput } from "@/lib/sessions/readiness";
import { rankCandidates, type Candidate } from "@/lib/team/suggestions";

const ctx = (over: Partial<CheckContext> = {}): CheckContext => ({
  mode: "physical",
  hall: "Main hall",
  link: null,
  clashWith: null,
  duties: [],
  paperUpdatedAt: null,
  stock: new Map(),
  ...over,
});
const check = (over: Partial<CheckInput>): CheckInput => ({
  kind: "hall",
  done: false,
  skipped: false,
  evidence: "",
  paperId: null,
  tuteIds: [],
  checkedAt: null,
  ...over,
});

describe("session readiness", () => {
  it("is not known with nothing to check, and skipped checks don't count", () => {
    expect(sessionReadiness([])).toBe("unknown");
    expect(sessionReadiness([{ kind: "lms", state: "skipped", reason: "" }])).toBe("unknown");
    expect(
      sessionReadiness([
        { kind: "hall", state: "ok", reason: "" },
        { kind: "lms", state: "skipped", reason: "" },
      ]),
    ).toBe("ready");
  });

  it("needs attention before it is unknown", () => {
    const unknown = { kind: "tutes" as const, state: "unknown" as const, reason: "" };
    expect(sessionReadiness([unknown, { kind: "hall", state: "ok", reason: "" }])).toBe("unknown");
    expect(sessionReadiness([unknown, { kind: "hall", state: "todo", reason: "" }])).toBe("needs_attention");
  });

  it("flags a double-booked hall even when ticked", () => {
    expect(checkState(check({ done: true }), ctx({ clashWith: "Grade 11" }))).toMatchObject({
      state: "problem",
      reason: "Hall also booked for Grade 11",
    });
    expect(checkState(check({ done: true }), ctx({ hall: null })).state).toBe("todo");
  });

  it("lets published duties decide staffing", () => {
    const staff = check({ kind: "staff" });
    expect(checkState(staff, ctx()).state).toBe("todo");
    expect(checkState({ ...staff, done: true }, ctx()).state).toBe("ok");
    const gap = ctx({
      duties: [
        { assigneeId: "a", state: "published" },
        { assigneeId: null, state: "published" },
      ],
    });
    expect(checkState({ ...staff, done: true }, gap)).toMatchObject({ state: "problem", reason: "1 duty has no one" });
    // A draft duty isn't staffing yet.
    expect(checkState(staff, ctx({ duties: [{ assigneeId: "a", state: "draft" }] })).state).toBe("todo");
  });

  it("asks for a fresh check when the paper changed after it was checked", () => {
    const paper = check({ kind: "paper", paperId: "p", done: true, checkedAt: "2026-12-18T04:00:00Z" });
    expect(checkState(paper, ctx({ paperUpdatedAt: "2026-12-18T03:00:00Z" })).state).toBe("ok");
    expect(checkState(paper, ctx({ paperUpdatedAt: "2026-12-18T05:00:00Z" })).state).toBe("todo");
  });

  it("reads tute stock without changing it", () => {
    const tutes = check({ kind: "tutes", tuteIds: ["t1", "t2"], done: true });
    expect(
      checkState(
        tutes,
        ctx({
          stock: new Map([
            ["t1", 5],
            ["t2", 0],
          ]),
        }),
      ).state,
    ).toBe("problem");
    expect(checkState(tutes, ctx({ stock: new Map([["t1", 5]]) })).state).toBe("unknown");
    expect(
      checkState(
        tutes,
        ctx({
          stock: new Map([
            ["t1", 5],
            ["t2", 3],
          ]),
        }),
      ).state,
    ).toBe("ok");
  });

  it("finds an overlapping session in the same hall, not back to back", () => {
    const me = { id: "a", centreId: "c", startsAt: "2026-12-20T03:00:00Z", endsAt: "2026-12-20T05:00:00Z" };
    const other = { id: "b", centreId: "c", state: "published", name: "Grade 12" };
    expect(hallClash(me, [{ ...other, startsAt: "2026-12-20T04:00:00Z", endsAt: "2026-12-20T06:00:00Z" }])).toBe(
      "Grade 12",
    );
    expect(hallClash(me, [{ ...other, startsAt: "2026-12-20T05:00:00Z", endsAt: "2026-12-20T06:00:00Z" }])).toBeNull();
    expect(hallClash(me, [{ ...other, state: "cancelled", startsAt: me.startsAt, endsAt: me.endsAt }])).toBeNull();
  });
});

const person = (id: string, over: Partial<Candidate> = {}): Candidate => ({
  id,
  name: `Member ${id}`,
  active: true,
  hasRole: true,
  dueWork: 0,
  clash: false,
  away: false,
  samples: 0,
  medianHours: null,
  ...over,
});

describe("suggested assignees", () => {
  it("leaves out inactive people and those without the role", () => {
    const out = rankCandidates([person("a", { active: false }), person("b", { hasRole: false }), person("c")]);
    expect(out.map((s) => s.id)).toEqual(["c"]);
  });

  it("puts clashes last and away people after free ones", () => {
    const out = rankCandidates([
      person("a", { clash: true }),
      person("b", { away: true }),
      person("c", { dueWork: 5 }),
    ]);
    expect(out.map((s) => [s.id, s.level])).toEqual([
      ["c", "available"],
      ["b", "away"],
      ["a", "clash"],
    ]);
  });

  it("orders by due work, then by speed only when every tied person has enough history", () => {
    const fast = person("z", { samples: 3, medianHours: 4 });
    const slow = person("a", { samples: 5, medianHours: 9 });
    expect(rankCandidates([slow, fast]).map((s) => s.id)).toEqual(["z", "a"]);
    // One tied person with two samples: back to the stable id order.
    const thin = person("m", { samples: 2, medianHours: 1 });
    expect(rankCandidates([slow, fast, thin]).map((s) => s.id)).toEqual(["a", "m", "z"]);
    expect(rankCandidates([person("b", { dueWork: 2 }), person("c", { dueWork: 1 })]).map((s) => s.id)).toEqual([
      "c",
      "b",
    ]);
  });

  it("explains each suggestion with counts", () => {
    const [s] = rankCandidates([person("a", { dueWork: 2, samples: 4, medianHours: 6 })]);
    expect(s.reasons).toEqual(["Free then", "2 things due", "Usually 6 h for this stage (4 done)"]);
    expect(rankCandidates([person("b", { samples: 1, medianHours: 2 })])[0].reasons).toContain(
      "Too little history to compare",
    );
  });
});
