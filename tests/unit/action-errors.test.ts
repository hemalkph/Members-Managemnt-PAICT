import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// A server action rejects when the connection drops. Uncaught inside a transition, that replaces the whole page
// with the error screen, so every awaited action on the class desk pages is caught (or sits in a try).
const FOLDERS = ["components/class-ops", "components/tutes", "components/fees", "components/class-desk", "components/student-details", "components/marks", "components/issues"];
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });

describe("server actions on the class desk pages", () => {
  it("never let a dropped connection reach the error screen", () => {
    const bare = FOLDERS.flatMap(files).flatMap((f) => {
      const src = readFileSync(f, "utf8");
      return [...src.matchAll(/await (\w+Action)\(/g)]
        .filter((m) => {
          const stmt = src.slice(m.index, src.indexOf(";", m.index));
          const before = src.slice(Math.max(0, m.index - 400), m.index);
          return !stmt.includes(".catch(") && !before.includes("try {");
        })
        .map((m) => `${f}:${src.slice(0, m.index).split("\n").length} ${m[1]}`);
    });
    expect(bare).toEqual([]);
  });
});
