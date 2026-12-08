import { describe, expect, it } from "vitest";
import { visibleTodos } from "@/lib/class-desk/todos";
import { parseCount } from "@/lib/class-desk/count";
import { acceptsFile } from "@/components/aceternity/file-upload";

describe("visibleTodos", () => {
  const t = (key: string, count: number) => ({ key, count, text: key });
  it("keeps open items in order, three at most", () => {
    expect(visibleTodos([t("a", 0), t("b", 2), t("c", 1), t("d", 5), t("e", 1)]).map((i) => i.key)).toEqual([
      "b",
      "c",
      "d",
    ]);
  });
  it("is empty when everything is done", () => {
    expect(visibleTodos([t("a", 0)])).toEqual([]);
  });
});

describe("parseCount", () => {
  it("reads whole numbers, zero included", () => {
    expect(parseCount("0")).toBe(0);
    expect(parseCount(" 1,250 ")).toBe(1250);
  });
  it("refuses blanks, decimals, negatives and huge numbers", () => {
    for (const bad of ["", "  ", "2.5", "-3", "abc", "100001"]) expect(parseCount(bad)).toBeNull();
    expect(parseCount("500", 400)).toBeNull();
  });
});

describe("acceptsFile", () => {
  it("matches the extension, any case", () => {
    expect(acceptsFile("Paid Nov.XLSX", ".csv,.xlsx")).toBe(true);
    expect(acceptsFile("paid.csv", ".csv, .xlsx")).toBe(true);
    expect(acceptsFile("paid.pdf", ".csv,.xlsx")).toBe(false);
    expect(acceptsFile("csv", ".csv")).toBe(false);
  });
});
