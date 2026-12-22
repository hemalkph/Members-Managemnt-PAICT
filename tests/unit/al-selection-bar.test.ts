import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SelectionBar } from "@/components/al-results/students-table";

const base = {
  count: 3,
  team: [],
  assignee: "__none__",
  busy: false,
  onAssigneeChange: () => {},
  onApply: () => {},
  onClear: () => {},
};

describe("selection bar", () => {
  it("offers Check again when some selected students have a result", () => {
    const html = renderToStaticMarkup(
      createElement(SelectionBar, { ...base, checkAgainNames: ["A", "B"], onCheckAgain: async () => true }),
    );
    expect(html).toContain("Check again");
  });

  it("hides it when none do, or for people who can't use it", () => {
    expect(renderToStaticMarkup(createElement(SelectionBar, { ...base, checkAgainNames: [], onCheckAgain: async () => true }))).not.toContain("Check again");
    expect(renderToStaticMarkup(createElement(SelectionBar, { ...base, checkAgainNames: ["A", "B"] }))).not.toContain("Check again");
  });
});
