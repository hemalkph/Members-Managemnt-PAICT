import { describe, expect, it } from "vitest";
import { findRepeat, titleKey } from "@/lib/review/repeats";
import { keyAllowed, reviewKey } from "@/lib/review/keys";
import { approveLabel, matchesSearch, previewKind } from "@/lib/review/preview";
import { SEND_BACK_REASONS } from "@/lib/review/reasons";
import { filterChips, parseWorkStatus } from "@/lib/review/navigation";

const a = (title: string, id = "x", extra: Partial<{ userId: string; month: string }> = {}) => ({
  id,
  title,
  userId: "u1",
  month: "2026-11",
  ...extra,
});
const el = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable }) as unknown as EventTarget;
const key = (k: string, target: EventTarget) => ({ key: k, target, metaKey: false, ctrlKey: false, altKey: false });

describe("repeats", () => {
  it("keeps numbers, so a series is not a repeat", () => {
    expect(titleKey("RFP 01")).toBe("rfp01");
    expect(findRepeat([a("RFP 01", "x1"), a("RFP 02", "x2")], a("RFP 02", "x2"))).toBeNull();
  });
  it("finds the same title written differently", () => {
    expect(findRepeat([a("RFP 01", "x1"), a("rfp-01", "x2")], a("rfp-01", "x2"))?.id).toBe("x1");
  });
  it("ignores other months and other members", () => {
    expect(findRepeat([a("RFP 01", "x1", { month: "2026-10" })], a("RFP 01", "x2"))).toBeNull();
    expect(findRepeat([a("RFP 01", "x1", { userId: "u2" })], a("RFP 01", "x2"))).toBeNull();
  });
});

describe("reviewKey", () => {
  it("does nothing while typing", () => {
    expect(reviewKey(key("a", el("TEXTAREA")))).toBeNull();
    expect(reviewKey(key("s", el("INPUT")))).toBeNull();
    expect(reviewKey(key("j", el("SELECT")))).toBeNull();
    expect(reviewKey(key("k", el("DIV", true)))).toBeNull();
  });
  it("maps the keys", () => {
    expect(reviewKey(key("a", el("DIV")))).toBe("approve");
    expect(reviewKey(key("s", el("DIV")))).toBe("sendBack");
    expect(reviewKey(key("j", el("DIV")))).toBe("next");
    expect(reviewKey(key("ArrowDown", el("DIV")))).toBe("next");
    expect(reviewKey(key("k", el("DIV")))).toBe("prev");
    expect(reviewKey(key("ArrowUp", el("DIV")))).toBe("prev");
    expect(reviewKey(key("x", el("DIV")))).toBeNull();
  });
  it("ignores keys held with a modifier", () => {
    expect(reviewKey({ ...key("a", el("DIV")), metaKey: true })).toBeNull();
  });
});

describe("previews and search", () => {
  it("knows images and PDFs", () => {
    expect(previewKind("Scan.PDF")).toBe("pdf");
    expect(previewKind("rfp4.png")).toBe("image");
    expect(previewKind("a.JPEG")).toBe("image");
    expect(previewKind("a.docx")).toBe("file");
  });
  it("searches title, member and role", () => {
    const row = { title: "RFP 03 MS", memberName: "Sinali Sandithna", roleName: "Paper Converting Team" };
    expect(matchesSearch(row, "sinali")).toBe(true);
    expect(matchesSearch(row, "rfp 03")).toBe(true);
    expect(matchesSearch(row, "converting")).toBe(true);
    expect(matchesSearch(row, "graphic")).toBe(false);
    expect(matchesSearch(row, "  ")).toBe(true);
  });
  it("labels an approval with a change", () => {
    expect(approveLabel(6, "pages", 80, true)).toBe("Approve 6 pages · Rs. 480.00");
    expect(approveLabel(8, "pages", 80, false)).toBe("Approve");
  });
  it("has the five send-back reasons", () => {
    expect(SEND_BACK_REASONS).toEqual(["Missing file", "Wrong role", "Wrong quantity", "Not finished", "Repeat"]);
  });
});

describe("filterChips", () => {
  it("names each active filter", () => {
    expect(filterChips({ role: "r1" }, { r1: "Graphic Design" })).toEqual([{ key: "role", label: "Graphic Design" }]);
    expect(filterChips({ section: "s1", member: "m1" }, { s1: "Creative", m1: "Sinali" })).toEqual([
      { key: "section", label: "Creative" },
      { key: "member", label: "Sinali" },
    ]);
  });
  it("no filters, no chips; an unknown id is skipped", () => {
    expect(filterChips({}, {})).toEqual([]);
    expect(filterChips({ role: "gone" }, {})).toEqual([]);
  });
});

describe("parseWorkStatus", () => {
  it("only accepts a single rejected", () => {
    expect(parseWorkStatus("rejected")).toBe("rejected");
    expect(parseWorkStatus("approved")).toBeNull();
    expect(parseWorkStatus(undefined)).toBeNull();
    expect(parseWorkStatus(["rejected", "x"])).toBeNull();
  });
});

describe("review keys inside overlays", () => {
  const sheet = { tagName: "DIV" };
  const lightbox = { tagName: "DIV" };
  const at = (dialog: object | null) => ({ tagName: "DIV", closest: () => dialog });
  const press = (target: unknown) => ({
    key: "a",
    target: target as EventTarget,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
  });

  it("ignores keys from a dialog other than the one handling them", () => {
    expect(reviewKey(press(at(lightbox)), sheet)).toBeNull();
    expect(reviewKey(press(at(lightbox)))).toBeNull();
  });
  it("still works inside its own sheet and on the page", () => {
    expect(reviewKey(press(at(sheet)), sheet)).toBe("approve");
    expect(reviewKey(press(at(null)))).toBe("approve");
  });
});

describe("keyAllowed", () => {
  it("A does nothing while the send-back reasons are open", () => {
    expect(keyAllowed("approve", { sendingBack: true, changing: false })).toBe(false);
    expect(keyAllowed("approve", { sendingBack: false, changing: false })).toBe(true);
  });
  it("S does nothing while the quantity is being changed", () => {
    expect(keyAllowed("sendBack", { sendingBack: false, changing: true })).toBe(false);
    expect(keyAllowed("sendBack", { sendingBack: true, changing: false })).toBe(true);
  });
});
