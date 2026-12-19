import { describe, expect, it } from "vitest";
import {
  actionText,
  conditionText,
  ruleBodySchema,
  runText,
  type RuleOptions,
  type RuleRun,
} from "@/lib/automation/rules";

const ID = "a0000000-0000-4000-8000-000000000001";
const options: RuleOptions = { roles: [{ id: ID, name: "Typists" }], members: [{ id: ID, name: "Mia" }], classes: [] };
const tell = { kind: "notify", title: "Look", role_id: ID };
const body = (patch: object) =>
  ruleBodySchema.safeParse({ trigger: "blocker.raised", condition: {}, actions: [tell], ...patch }).success;

describe("automation rules", () => {
  it("accepts only notices and tasks, with one receiver each", () => {
    expect(body({})).toBe(true);
    expect(body({ actions: [{ ...tell, user_id: ID }] })).toBe(false);
    expect(body({ actions: [{ kind: "notify", title: "Look" }] })).toBe(false);
    expect(body({ actions: [{ ...tell, url: "https://example.test" }] })).toBe(false);
    expect(body({ actions: [{ kind: "payment", title: "Pay", user_id: ID }] })).toBe(false);
    expect(body({ actions: [] })).toBe(false);
    expect(body({ trigger: "member.deleted" })).toBe(false);
    expect(body({ condition: { category: "accuracy" } })).toBe(false);
  });

  it("says what a rule does, also when a name is gone", () => {
    expect(conditionText({ trigger: "blocker.raised", condition: {}, actions: [] }, options)).toBeNull();
    expect(
      conditionText({ trigger: "blocker.raised", condition: { category: "tools", role_id: ID }, actions: [] }, options),
    ).toBe("Only Typists work, tools or access");
    const task = { kind: "task", title: "Help", user_id: ID, due_days: 1, note: "", priority: "normal" } as const;
    expect(actionText(task, options)).toBe("Give Mia a task: Help, due in 1 day");
    expect(actionText({ ...task, due_days: 0 }, { ...options, members: [] })).toBe(
      "Give a member who left a task: Help, due the same day",
    );
  });

  it("names each run's result", () => {
    const run = { state: "done", told: 2, attempts: 1 } as RuleRun;
    expect(runText(run)).toBe("Told 2 people");
    expect(runText({ ...run, told: 0 })).toBe("Task given");
    expect(runText({ ...run, state: "failed", attempts: 3 })).toBe("Failed 3 times");
  });
});
