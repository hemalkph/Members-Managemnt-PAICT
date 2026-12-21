import { describe, expect, test } from "vitest";
import { alRoleFor } from "@/lib/al-results/role";

describe("alRoleFor", () => {
  test("edit access makes a manager", () => expect(alRoleFor("edit", false)).toBe("manager"));
  test("page access wins over the helper list", () => expect(alRoleFor("view", true)).toBe("viewer"));
  test("no page access but on the helper list makes a helper", () => expect(alRoleFor("none", true)).toBe("helper"));
  test("neither means no access", () => expect(alRoleFor("none", false)).toBeNull());
});
