import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The list drops to one column the moment the panel closes. If AnimatePresence keeps the panel for even a frame,
// it wraps under the list as a full-width ghost, so the side panel must unmount as soon as `open` turns false.
describe("Inspector side panel", () => {
  const src = readFileSync("components/class-desk/inspector.tsx", "utf8");
  const wide = src.slice(src.indexOf("if (wide)"), src.indexOf("<motion.aside"));
  it("is not held by AnimatePresence when it closes", () => expect(wide).not.toMatch(/AnimatePresence/));
  it("has no exit animation", () =>
    expect(
      src.slice(src.indexOf("<motion.aside"), src.indexOf("className=", src.indexOf("<motion.aside"))),
    ).not.toMatch(/exit=/));
});
