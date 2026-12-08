import { describe, expect, it } from "vitest";
import { bandCopy } from "@/lib/work/band";

describe("bandCopy", () => {
  it("tells a member with no roles the one next step, with no figures or log button", () => {
    expect(bandCopy({ hasRoles: false, monthName: "December 2026", deadline: null })).toEqual({
      title: "No roles yet",
      note: "Ask an admin to assign your roles, then you can log work here",
      canLog: false,
    });
  });
  it("leads with the open deadline", () => {
    expect(
      bandCopy({ hasRoles: true, monthName: "December 2026", deadline: { monthName: "November 2026", lastDay: "10 Dec", daysLeft: 3 } }),
    ).toEqual({ title: "Get your November 2026 work in by 10 Dec", note: "3 days left", canLog: true });
    expect(
      bandCopy({ hasRoles: true, monthName: "December 2026", deadline: { monthName: "November 2026", lastDay: "10 Dec", daysLeft: 1 } }).note,
    ).toBe("Last day");
  });
  it("names the month otherwise", () => {
    expect(bandCopy({ hasRoles: true, monthName: "December 2026", deadline: null })).toEqual({
      title: "Your December 2026 work",
      note: "Log each piece of work when it is done",
      canLog: true,
    });
  });
});
