import { describe, expect, it } from "vitest";
import type { PackingTray, PostCardSummary, PostDraftRow } from "@/lib/post/queries";
import { parseRosterTable } from "@/lib/post/roster";
import { asItWas, bundlesOf, choicesOfFill, fillOf, fillText, isSpecialList, markWords, packLines, readSpecial, specialGroups, specialPacks, toSpecials } from "@/lib/post/special";

const MONTH = "2026-06";
const t = (id: string, name: string, code = id) => ({ tute_id: id, name, code, qty: 1 });
const JUNE = [t("html", "HTML"), t("gates", "Logic Gates - Part 01")];
const MAY = [t("theory", "Networking Theory"), t("diagram", "Networking Diagram")];
const APRIL = [t("rfp7", "Ranking Full Paper 07", "RFP-07"), t("rfp8", "Ranking Full Paper 08", "RFP-08")];
const card = (id: string, name: string, over: Partial<PostCardSummary> = {}) =>
  ({ id, name, code: null, archived: false, base: JUNE, extras: [t("start", "Start pack")], months: [{ month: "2026-05", items: MAY }, { month: "2026-04", items: APRIL }], ...over }) as PostCardSummary;
const cards = [card("gr", "2026 Grand Revision"), card("gf", "2026 Grand Revision Full Payment"), card("mr", "2026 08 Month Revision", { months: [] }), card("t", "2028 Theory", { code: "28T" })];
const tutes = [...JUNE, ...MAY, ...APRIL, t("py1", "Python Tute 01"), t("py2", "Python Tute 02"), t("qb", "Number System - QB", "L03-QB")].map((x) => ({ id: x.tute_id, name: x.name, code: x.code }));
const shelf = { cards, tutes, month: MONTH };
const nameOf = (id: string) => tutes.find((x) => x.id === id)?.name ?? id;

/** Class, what they get in words, and what is not clear. */
const read = (text: string, cardId?: string) => {
  const r = readSpecial(text, shelf, cardId);
  const c = cards.find((x) => x.id === r.cardId);
  return [r.cardId, fillText(r.fill, bundlesOf(r.fill.items, c, nameOf), MONTH), ...r.unclear.map((u) => u.text)];
};

describe("what the words of a special list mean", () => {
  it.each([
    ["2026 GR JUNE(MAY TUTES INCLUDE)", ["gr", "June’s and May’s tutes"]],
    ["2026 GR JUNE(MAY INCLUDE)", ["gr", "June’s and May’s tutes"]],
    ["2026 GR F.P(APR,MAY, JUNE TUTES INCLUDE)", ["gf", "June’s, April’s and May’s tutes"]],
    ["2026 GR F.P(APRIL,MAY TUTES INCLUDE)", ["gf", "June’s, April’s and May’s tutes"]],
    ["2026 GR MAY(MAY TUTE ONLY)", ["gr", "Only May’s tutes"]],
    ["2026 GR F.P(DOUBLE )", ["gf", "June’s tutes, two of each"]],
    ["2028 T JUNE (MAY TUTE INCLUDE)", ["t", "June’s and May’s tutes"]],
    ["26GRJUN - 2", ["gr", "June’s tutes, two of each"]],
    ["26GRMAY", ["gr", "Only May’s tutes"]],
    ["26GRMAY - N", ["gr", "Only May’s tutes and start"]],
    ["26GRJUN + MAY", ["gr", "June’s and May’s tutes"]],
    ["26GRMAY (JUNE TUTES ALSO)", ["gr", "June’s and May’s tutes"]],
  ])("reads the months in %s", (text, want) => expect(read(text)).toEqual(want));

  it.each([
    ["2026 GR JUNE(PYTHON TUTE 2)", ["gr", "June’s tutes and Python Tute 02"]],
    ["2026 GR (NUMBER SYSTEM QB ONLY)", ["gr", "Only Number System - QB"]],
    ["2026 GR JUNE (RFP 7 & RANKING PAPER 8)", ["gr", "June’s and April’s tutes"]],
    ["2026 GR JUNE (NETWORKING THEORY INCULDED)", ["gr", "June’s tutes and Networking Theory"]],
    ["2026 GR F.P (PYTHON 2 ONLY, DOUBLE)", ["gf", "Only Python Tute 02, two copies"]],
    // It is in June's parcel already.
    ["2026 GR JUNE (HTML TUTE INCLUDE)", ["gr", "June’s tutes"]],
  ])("finds the tutes in %s", (text, want) => expect(read(text)).toEqual(want));

  it("asks instead of guessing", () => {
    expect(read("2026 GR JUNE (NETWORK TUTE)")).toEqual(["gr", "June’s tutes", "NETWORK TUTE"]);
    expect(read("2026 GR JUNE (PYTHON INCLUDE)")).toEqual(["gr", "June’s tutes", "PYTHON"]);
    expect(read("2026 GR JUNE (PYTHON 3)")).toEqual(["gr", "June’s tutes", "PYTHON 3"]);
    // This class has no plan for May.
    expect(read("26 8MR JUNE (MAY TUTES INCLUDE)")).toEqual(["mr", "June’s tutes", "May’s tutes"]);
    expect(read("2026 GFR JUNE (MAY TUTES INCLUDE)")[0]).toBeNull();
    expect(read("2026 GFR JUNE (MAY TUTES INCLUDE)", "gr")).toEqual(["gr", "June’s and May’s tutes"]);
    expect(read("")).toEqual([null, "June’s tutes"]);
  });

  it("keeps the month of a tute, so it is never sent twice", () => {
    expect(readSpecial("2026 GR JUNE (NETWORKING THEORY)", shelf).fill.items).toEqual([{ tute_id: "theory", month: "2026-05", qty: 1 }]);
    expect(readSpecial("2026 GR JUNE (PYTHON 2)", shelf).fill.items).toEqual([{ tute_id: "py2", month: MONTH, qty: 1 }]);
    // A month after December is next year's, the ones before it are this year's.
    expect(readSpecial("26GRJAN", { ...shelf, month: "2026-12" }).unclear).toEqual([{ text: "January’s tutes", month: "2027-01" }]);
    expect(readSpecial("26GRMAR", { ...shelf, month: "2026-12" }).unclear).toEqual([{ text: "March’s tutes", month: "2026-03" }]);
  });

  it("marks the part that makes them special", () => {
    expect(markWords("2026 GR JUNE (MAY TUTES)")).toEqual(["2026 GR JUNE ", "(MAY TUTES)"]);
    expect(markWords("26GRJUN - 2")).toEqual(["26GRJUN", " - 2"]);
    expect(markWords("26GRMAY")).toEqual(["26GR", "MAY"]);
    expect(markWords("Something")).toEqual(["Something", ""]);
  });
});

describe("a special file", () => {
  const special = (name: string, ...descriptions: string[]) => isSpecialList({ name, descriptions }, cards);
  it("is told apart from the list of a class", () => {
    expect(special("Tutes - specials.csv", "26GRJUN")).toBe(true);
    expect(special("June.xlsx", "2026 GR JUNE(MAY TUTES INCLUDE)", "2026 GR F.P(DOUBLE)")).toBe(true);
    expect(special("26GR June.csv", "26GRJUN", "26GRJUN - N", "26GRJUN - 2")).toBe(false);
    expect(isSpecialList({ name: "Special class.csv", descriptions: ["26SCJUN"] }, [{ name: "Special class" }])).toBe(false);
  });

  // The courier's sheet: the sender's columns come first, with the same headings.
  const line = (n: number, words: string) => ["", String(n), "Our office", "Sender road", "", "", "Sender city", "Desk", "0110000000", "", `Student ${n}`, "1 Test Road", "Lane 2", "", "Kandy", `0770${n}`, "", "", "1", "", "Doc", "1", words];
  const sheet = (...lines: string[][]) => [
    ["TRACKING", "YOUR REFERENCE", "SENDER'S ADDRESS (FROM)", "", "", "", "", "SENDER'S CONTACT DETAILS", "", "", "RECEIVER'S ADDRESS (TO)", "", "", "", "", "RECEIVER'S CONTACT DETAILS", "", "", "WEIGHT", "BILLING", "ITEM DETAILS"],
    ["", "", "NAME*", "ADDRESS LINE 1*", "ADDRESS LINE 2", "ADDRESS LINE 3", "ADDRESS LINE 4 - CITY*", "CONTACT NAME", "CONTACT NUMBER 1", "CONTACT NUMBER 2", "NAME*", "ADDRESS LINE 1*", "ADDRESS LINE 2", "ADDRESS LINE 3", "ADDRESS LINE 4 - CITY*", "CONTACT NUMBER 1*", "CONTACT NUMBER 2", "NIC", "g", "", "ITEM TYPE*", "NUMBER OF PIECES*", "DESCRIPTION"],
    ...lines,
  ];
  it("can be the courier's own sheet", () => {
    const { rows } = parseRosterTable(sheet(line(990701, "2026 GR JUNE(MAY TUTES INCLUDE)")));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sourceRow: 3, name: "Student 990701", address: "1 Test Road, Lane 2", city: "Kandy", phone1: "0770990701", description: "2026 GR JUNE(MAY TUTES INCLUDE)" });
  });

  it("is saved unchecked, one row for each student, after every class is known", () => {
    const { rows } = parseRosterTable(
      sheet(line(990711, "2026 GR JUNE(MAY TUTES INCLUDE)"), line(990712, "2026 GFR JUNE(DOUBLE)"), line(990711, "2026 GR JUNE(PYTHON 2)"), line(990711, "2026 GR F.P(MAY TUTE ONLY)")),
    );
    const first = toSpecials(rows, shelf, new Map());
    expect([first.ask?.code, first.ask?.rows.length]).toEqual(["26GFR", 1]);
    const { ready, ask } = toSpecials(rows, shelf, new Map([["26GFR", "gr"]]));
    expect(ask).toBeNull();
    expect(ready.map((r) => [r.name, r.card_id, r.sets, r.choices.length, r.ok])).toEqual([["Student 990711", "gr", 1, 3, false], ["Student 990712", "gr", 2, 0, false], ["Student 990711", "gf", 1, 2, false]]);
    expect(ready[0].special).toBe("2026 GR JUNE(MAY TUTES INCLUDE)\n2026 GR JUNE(PYTHON 2)");
    expect(ready[0].issues).toEqual([]);
  });
});

describe("one special parcel", () => {
  const row = (over: Partial<PostDraftRow>) => ({ id: "r", content_month: MONTH, sets: 1, choices: [], ...over }) as unknown as PostDraftRow;
  it("comes back from the database as it was saved", () => {
    for (const fill of [readSpecial("2026 GR JUNE (MAY TUTES)", shelf).fill, readSpecial("2026 GR (DOUBLE)", shelf).fill, readSpecial("2026 GR MAY (DOUBLE)", shelf).fill]) {
      const choices = choicesOfFill(fill).map((c) => ({ month: null, qty: null, ...c }));
      expect(fillOf(row({ sets: fill.sets, choices } as never))).toEqual(fill);
    }
    // Single tutes taken out of the class set by hand are shown as a parcel, not as words.
    expect(fillOf(row({ choices: [{ action: "exclude", tute_id: "html", month: null, qty: null }] }))).toBeNull();
  });
  it("remembers what Undo has to put back", () => {
    const choices = [{ action: "exclude", tute_id: "html", month: null, qty: null }, { action: "add", tute_id: "qb", month: "2026-05", qty: 2 }] as PostDraftRow["choices"];
    expect(asItWas(row({ choices, sets: 2 }))).toEqual({
      row_id: "r", special: null, ok: false, content_month: MONTH, sets: 2,
      choices: [{ action: "exclude", tute_id: "html" }, { action: "add", tute_id: "qb", qty: 2, month: "2026-05" }],
    });
  });
});

describe("what packers see", () => {
  const item = (x: ReturnType<typeof t>, month: string, qty = 1) => ({ ...x, qty, month, rack_shelf: null, rack_slot: null });
  const tray = (n: number, items: PackingTray["items"], left_out: PackingTray["left_out"] = []) =>
    ({ tray: n, special: true, total: 1, packed: 0, remaining: 1, items, left_out }) as PackingTray;
  const both = [...JUNE.map((x) => item(x, MONTH)), ...MAY.map((x) => item(x, "2026-05"))];

  it("puts the same parcels together, and never one that must stay without something", () => {
    const packs = specialPacks([tray(3, both), tray(4, [...both].reverse()), tray(5, both, JUNE), tray(6, both.map((i) => ({ ...i, qty: 2 })))]);
    expect(packs.map((p) => [p.trays.map((x) => x.tray), p.total])).toEqual([[[3, 4], 2], [[5], 1], [[6], 1]]);
    // The short words differ too, so nobody opens the wrong one.
    expect(packs.map((p) => packLines(p.trays[0], MONTH).filter((l) => !l.out).map((l) => l.brief).join(", "))).toEqual([
      "June’s tutes, May’s tutes",
      "June’s tutes, May’s tutes",
      "June’s tutes, two of each, May’s tutes, two of each",
    ]);
  });
  it("says what goes in and what stays out", () => {
    const say = (x: PackingTray) => packLines(x, MONTH).map((l) => `${l.out ? "NOT " : ""}${l.name} | ${l.note}`);
    expect(say(tray(1, both))).toEqual([
      "June’s tutes | One of each: HTML, Logic Gates - Part 01",
      "May’s tutes | One of each: Networking Theory, Networking Diagram",
    ]);
    expect(say(tray(1, MAY.map((x) => item(x, "2026-05")), JUNE))[0]).toBe("NOT June’s tutes | Do not put these in");
    // Only one of the class's tutes was left out, so it is named.
    expect(say(tray(1, [item(JUNE[0], MONTH, 2)], [JUNE[1]]))).toEqual(["NOT Logic Gates - Part 01 | Do not put these in", "HTML | Two copies"]);
  });
  it("still names every tute before the database sends months", () => {
    expect(packLines({ items: both.map(({ month, ...i }) => (void month, i)) }, MONTH).map((l) => l.name).sort()).toEqual(["HTML", "Logic Gates - Part 01", "Networking Diagram", "Networking Theory"]);
  });
});

describe("everybody who is special", () => {
  const add = MAY.map((x) => ({ action: "add", tute_id: x.tute_id, month: "2026-05", qty: 1 }));
  const row = (id: string, over: object = {}) => ({ id, card_id: "gr", special: "x", special_ok: true, sets: 1, choices: add, source: {}, removed: false, hold_reason: null, ...over }) as unknown as PostDraftRow;
  it("puts the same parcels on one line, and says when part of it was sent before", () => {
    const rows = [row("a"), row("b", { choices: [...add].reverse() }), row("c"), row("d", { sets: 2 }), row("e", { removed: true }), row("f", { special: null, choices: [] })];
    const sent = new Map([["c", { row_id: "c", covered: true, more: true }]]) as never;
    expect(specialGroups(rows, cards, sent).map((g) => [g.rows.map((r) => r.id), g.sent])).toEqual([[["a", "b"], null], [["c"], "class"], [["d"], null]]);
  });
});
