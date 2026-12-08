import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The list drops to one column the moment the panel closes; a fading panel would wrap under it as a ghost row.
describe("Inspector side panel", () => {
  it("leaves at once instead of fading out under the list", () => {
    const src = readFileSync("components/class-desk/inspector.tsx", "utf8");
    const aside = src.slice(src.indexOf("<motion.aside"), src.indexOf("className=", src.indexOf("<motion.aside")));
    expect(aside).not.toMatch(/exit=/);
  });
});
