import { describe, expect, test } from "vitest";
import { schemeGroups } from "@/lib/papers/schemes";

const f = (id: string) => ({ id });

describe("marking schemes of a paper set", () => {
  test("a new pair with one scheme says it covers both parts", () => {
    const groups = schemeGroups([
      { id: "m", part: "mcq", files: { typeset_si: f("q1") } },
      { id: "e", part: "essay", files: { scheme: f("s1"), scheme_en: f("s2") } },
    ]);
    expect(groups).toEqual([
      {
        key: "e",
        title: "MCQ + SE & Essay",
        files: [
          { stage: "scheme", label: "Sinhala", file: f("s1") },
          { stage: "scheme_en", label: "English", file: f("s2") },
        ],
      },
    ]);
  });

  test("older papers with a scheme on each part show both, MCQ first", () => {
    const groups = schemeGroups([
      { id: "e", part: "essay", files: { scheme_rewrite: f("s2") } },
      { id: "m", part: "mcq", files: { scheme: f("s1") } },
    ]);
    expect(groups.map((g) => [g.title, g.files.map((x) => x.label)])).toEqual([
      ["MCQ", ["Sinhala"]],
      ["SE & Essay", ["Sinhala – clear copy"]],
    ]);
  });

  test("an MCQ scheme alone is only the MCQ's, while the SE & Essay one is not finished", () => {
    const groups = schemeGroups([
      { id: "m", part: "mcq", files: { scheme: f("s1") } },
      { id: "e", part: "essay", files: { typeset_si: f("q") } },
    ]);
    expect(groups.map((g) => g.title)).toEqual(["MCQ"]);
  });

  test("a single paper has no part title, and no scheme means no groups", () => {
    expect(schemeGroups([{ id: "x", part: "full", files: { scheme: f("s") } }])[0].title).toBeNull();
    expect(schemeGroups([{ id: "x", part: "mcq", files: {} }])).toEqual([]);
  });
});
