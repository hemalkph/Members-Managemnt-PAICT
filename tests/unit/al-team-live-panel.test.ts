import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { TeamLivePanel } from "@/components/al-results/team-live-panel";
import type { AlTeamMember } from "@/lib/al-results/types";
import { makeStudent } from "./al-fixtures";

const team: AlTeamMember[] = [
  { id: "m1", fullName: "Nimal Example", isAdmin: false, isHelper: false },
  { id: "h1", fullName: "Amaya Example", isAdmin: false, isHelper: true },
];
const noop = () => {};
const base = { team, onAddHelper: noop, onOpenDistribute: noop, onFilterByMember: noop, onOpenStudent: noop };

describe("TeamLivePanel", () => {
  test("shows the board, the helper tag and the newest results", () => {
    const html = renderToString(
      createElement(TeamLivePanel, {
        ...base,
        students: [
          makeStudent({ id: "a", fullName: "Student 990001", assignedTo: "h1", checkStatus: "found", ictGrade: "A", checkedBy: "h1", checkedAt: new Date().toISOString() }),
        ],
        online: [{ userId: "h1", name: "Amaya Example", working: true, since: new Date().toISOString() }],
        connected: true,
        canManage: true,
      }),
    );
    expect(html).toContain("Amaya Example");
    expect(html).toContain("Helper");
    expect(html).toContain("On a student");
    expect(html).toContain("Student 990001");
    expect(html).toContain("Helpers");
  });

  test("a viewer gets no helper or auto-split buttons, and an empty batch says so", () => {
    const html = renderToString(createElement(TeamLivePanel, { ...base, students: [], online: [], connected: false, canManage: false }));
    expect(html).not.toContain("Auto-split");
    expect(html).not.toContain(">Helpers<");
    expect(html).toContain("Reconnecting");
    expect(html).toContain("No results saved yet");
  });
});
