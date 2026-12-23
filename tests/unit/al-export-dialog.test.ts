import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ExportDialog } from "@/components/al-results/export-dialog";
import type { AlCampaign } from "@/lib/al-results/types";
import { makeStudent } from "./al-fixtures";

vi.mock("@/lib/actions/al-results", () => ({ getAlCallLogAction: vi.fn(), logAlExportAction: vi.fn() }));
// A dialog draws nothing on the server, so only its content is looked at.
vi.mock("@/components/class-desk/step-sheet", () => ({ StepSheet: ({ children }: { children: ReactNode }) => children }));

const students = [...Array(12)].map((_, i) =>
  makeStudent({ id: `s${i}`, fullName: `Example ${i}`, checkStatus: "found", stream: i % 2 ? "Commerce" : "Arts", zScore: 2 - i / 10 }),
);
const render = (over: Partial<Parameters<typeof ExportDialog>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(ExportDialog, {
      onClose: () => {},
      campaign: { id: "c1", title: "2026 batch", examYear: 2026 } as AlCampaign,
      students,
      filteredStudents: students,
      team: [],
      exportedBy: "Editor Example",
      canIncludeContacts: true,
      ...over,
    }),
  );
const CONTACTS = ["Mobile", "WhatsApp", "Email", "NIC"];

describe("the A/L export window", () => {
  it("offers contact columns to editors only, and starts without them", () => {
    const editor = render();
    const viewer = render({ canIncludeContacts: false });
    for (const name of CONTACTS) {
      expect(editor).toContain(`<span class="sr-only">Add </span>${name}<`);
      expect(viewer).not.toContain(`</span>${name}<`);
    }
    for (const secret of ["0771234567", "one@example.com", "200709805432"]) expect(editor).not.toContain(secret);
  });

  it("offers the call sheets, which have phone numbers, to editors only", () => {
    for (const name of ["District rank calls", "Island rank calls"]) {
      expect(render()).toContain(name);
      expect(render({ canIncludeContacts: false })).not.toContain(name);
    }
  });

  it("filters by district and island rank as well as Z-score", () => {
    for (const label of ["District rank", "Island rank", "Z-score"]) {
      for (const end of ["from", "to"]) expect(render()).toContain(`aria-label="${label} ${end}"`);
    }
  });

  it("asks which students only when the list is filtered", () => {
    expect(render()).not.toContain("Current list");
    const html = render({ filteredStudents: students.slice(0, 4) });
    expect(html).toContain("All 12");
    expect(html).toContain("Current list, 4");
  });

  it("shows the first 8 students, highest Z-score first, and offers every stream", () => {
    const html = render();
    expect(html).toContain("12 students");
    expect(html).toContain("Showing the first 8 of 12");
    expect(html).toContain("Example 7");
    expect(html).not.toContain("Example 8");
    for (const name of ["Commerce", "Arts", "Top 200", "Not collected yet"]) expect(html).toContain(name);
  });
});
