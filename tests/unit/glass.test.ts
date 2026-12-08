import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { glassClass } from "@/components/fx/glass-class";

describe("glassClass", () => {
  it("names the utility for each variant, with the sheen only when interactive", () => {
    expect(glassClass("panel")).toBe("glass-panel");
    expect(glassClass("pill", true)).toBe("glass-pill glass-sheen");
  });

  it("has a utility for every variant and solid fallbacks", () => {
    const css = readFileSync("app/globals.css", "utf8");
    for (const v of ["bar", "panel", "pill", "card"]) expect(css).toContain(`@utility glass-${v}`);
    expect(css).toContain("prefers-reduced-transparency: reduce");
    expect(css).toContain("@supports not (backdrop-filter");
  });
});
