// The three label designs, for a receiver and for the sender. Made-up details only.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { fitKey, LabelFace, type StudioLabel } from "@/components/post/label-sheet";
import { postSenderSchema } from "@/lib/core/validation";
import { DEFAULT_LAYOUT, LABEL_DESIGNS, sheetLayoutSchema, type SheetLayout } from "@/lib/post/sheets";

const receiver: StudioLabel = {
  id: "p1",
  tray: 1,
  slot: 12,
  special: false,
  name: "Sample Learner",
  address: "No 1, Sample Road,\nSample Watta",
  city: "Bentota",
  phone1: "0700000000",
  phone2: "0700000001",
  ref: "SAMPLE-001",
  label_rev: 1,
  letter: "A",
  code: "A-012",
};
const draw = (label: StudioLabel, layout: Partial<SheetLayout>) =>
  renderToStaticMarkup(createElement(LabelFace, { label, layout: { ...DEFAULT_LAYOUT, ...layout } }));

describe("label designs", () => {
  test("a layout saved before designs existed opens as Classic", () => {
    const old: Record<string, unknown> = { ...DEFAULT_LAYOUT };
    delete old.design;
    expect(sheetLayoutSchema.parse(old)).toEqual(DEFAULT_LAYOUT);
    expect(sheetLayoutSchema.safeParse({ ...DEFAULT_LAYOUT, design: "other" }).success).toBe(false);
  });

  test.each(LABEL_DESIGNS)("$label prints every receiver detail and its parcel code", ({ value }) => {
    const html = draw(receiver, { design: value });
    for (const text of ["Sample Learner", "Sample Watta", "Bentota", "0700000000", "0700000001", "SAMPLE-001", "A-012"]) expect(html).toContain(text);
  });

  test.each(LABEL_DESIGNS)("$label leaves the reference and code off a sender label", ({ value }) => {
    const html = draw({ ...receiver, sender: true }, { design: value });
    expect(html).toMatch(/Sender Details|From/);
    expect(html).not.toMatch(/SAMPLE-001|A-012|REF No|Reference|Parcel/);
  });

  test.each(LABEL_DESIGNS)("$label hides the fields that are switched off", ({ value }) => {
    const html = draw(receiver, { design: value, showSlot: false, fields: { name: true, address: true, city: false, ref: false, tel: false } });
    expect(html).toContain("Sample Learner");
    expect(html).not.toMatch(/Bentota|SAMPLE-001|A-012|0700000000/);
  });

  test("a tight fit approved in one design does not carry to another", async () => {
    const keys = await Promise.all(LABEL_DESIGNS.map((d) => fitKey(receiver, { ...DEFAULT_LAYOUT, design: d.value })));
    expect(new Set(keys).size).toBe(3);
  });

  test("sender details need a name, an address and real phone numbers", () => {
    const ok = { name: "Sample Institute", address: "No 1, Sample Road", city: "", phone1: "0110000000", phone2: "", layout: DEFAULT_LAYOUT };
    expect(postSenderSchema.safeParse(ok).success).toBe(true);
    expect(postSenderSchema.safeParse({ ...ok, name: " " }).success).toBe(false);
    expect(postSenderSchema.safeParse({ ...ok, phone1: "12345" }).success).toBe(false);
  });
});
