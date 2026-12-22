import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ExportWorkbookForm } from "@/components/al-results/export-workbook-dialog";
import { DEFAULT_AL_SHEETS } from "@/lib/al-results/workbook";

vi.mock("@/lib/actions/al-results", () => ({ logAlExportAction: vi.fn() }));

const render = (over: Partial<Parameters<typeof ExportWorkbookForm>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(ExportWorkbookForm, {
      totalCount: 300,
      filteredCount: 300,
      canIncludeContacts: true,
      value: { scope: "all", sheets: DEFAULT_AL_SHEETS, contacts: false },
      onChange: () => {},
      ...over,
    }),
  );

describe("export workbook form", () => {
  it("offers contact details to editors only", () => {
    expect(render()).toContain("Include contact details");
    expect(render({ canIncludeContacts: false })).not.toContain("Include contact details");
  });

  it("asks which students only when the list is filtered", () => {
    expect(render()).not.toContain("Current list");
    const html = render({ filteredCount: 40 });
    expect(html).toContain("All 300");
    expect(html).toContain("Current list, 40");
  });

  it("starts with every sheet but Not collected yet, and no contacts", () => {
    const html = render();
    expect(html.match(/role="checkbox"[^>]*aria-checked="true"/g)).toHaveLength(6);
    expect(html.match(/role="checkbox"[^>]*aria-checked="false"/g)).toHaveLength(2);
    for (const name of ["Top 10", "Top 50", "Top 100", "Top 200", "Not collected yet"]) expect(html).toContain(name);
  });
});
