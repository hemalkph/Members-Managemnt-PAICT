import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Shared pieces (Inspector slide, Stamp landing, sliding tabs) rely on one MotionConfig to honour Reduce motion.
describe("reduced motion", () => {
  it("wraps every app page in MotionRoot", () => {
    const layout = readFileSync("app/(app)/layout.tsx", "utf8");
    expect(layout).toMatch(/<MotionRoot>\s*\{children\}\s*<\/MotionRoot>/);
  });
});
