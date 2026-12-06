import { Script } from "node:vm";
import { describe, expect, it } from "vitest";
import {
  HELPER_SOURCE,
  HELPER_TEXT_MAX,
  HELPER_VERSION,
  helperNeedsUpdate,
  helperNic,
  helperResultProblem,
  readHelperMessage,
} from "@/lib/al-results/doenets-helper";
import { buildHelperScript } from "@/lib/al-results/doenets-helper-script";
import { parseDoenetsText } from "@/lib/al-results/parse-doenets";

describe("doenets helper messages", () => {
  it("reads the helper's state", () => {
    expect(readHelperMessage({ source: HELPER_SOURCE, type: "state", version: "1.0.0", tabOpen: true })).toEqual({
      type: "state",
      version: "1.0.0",
      tabOpen: true,
    });
  });

  it("ignores messages from anything else", () => {
    expect(readHelperMessage({ source: "paict-app", type: "state", version: "1", tabOpen: true })).toBeNull();
    expect(readHelperMessage({ source: HELPER_SOURCE, type: "check" })).toBeNull();
    expect(readHelperMessage({ source: HELPER_SOURCE, type: "result", jobId: 5, text: "x" })).toBeNull();
    expect(readHelperMessage("hello")).toBeNull();
    expect(readHelperMessage(null)).toBeNull();
  });

  it("cuts very long result text", () => {
    const msg = readHelperMessage({ source: HELPER_SOURCE, type: "result", jobId: "s1", text: "x".repeat(50_000) });
    expect(msg?.type === "result" && msg.text.length).toBe(HELPER_TEXT_MAX);
  });

  it("accepts only real NICs", () => {
    expect(helperNic(" 200600000000 ")).toBe("200600000000");
    expect(helperNic("991234567v")).toBe("991234567V");
    expect(helperNic("12345")).toBeNull();
    expect(helperNic(null)).toBeNull();
  });

  it("knows when the installed helper is old", () => {
    expect(helperNeedsUpdate("0.9.0")).toBe(true);
    expect(helperNeedsUpdate(HELPER_VERSION)).toBe(false);
    expect(helperNeedsUpdate("9.0.0")).toBe(false);
    expect(helperNeedsUpdate(null)).toBe(false);
  });
});

describe("doenets helper script", () => {
  const script = buildHelperScript("https://members.example.lk");
  const header = script.slice(0, script.indexOf("// ==/UserScript=="));

  it("runs only on doenets.lk results and our app", () => {
    const where = header.split("\n").filter((l) => /^\/\/ @(match|include)\b/.test(l));
    expect(where).toEqual([
      "// @match        https://www.doenets.lk/examresults*",
      "// @include      https://members.example.lk/*",
    ]);
  });

  it("asks only for its own storage and makes no web requests", () => {
    const grants = header.split("\n").filter((l) => l.startsWith("// @grant"));
    expect(grants.map((l) => l.split(/\s+/)[2]).sort()).toEqual([
      "GM_addValueChangeListener",
      "GM_deleteValue",
      "GM_getValue",
      "GM_setValue",
    ]);
    expect(header).not.toContain("@connect");
    expect(script).not.toMatch(/GM_xmlhttpRequest|fetch\(|XMLHttpRequest|innerHTML/);
  });

  it("carries the app's version and install address", () => {
    expect(header).toContain(`// @version      ${HELPER_VERSION}`);
    expect(header).toContain("// @updateURL    https://members.example.lk/al-results/helper.user.js");
  });

  it("is valid JavaScript", () => {
    expect(() => new Script(script)).not.toThrow();
  });

  it("refuses an origin that isn't a web address", () => {
    expect(() => buildHelperScript("javascript:alert(1)")).toThrow();
  });
});

describe("doenets.lk result box", () => {
  // The result box's text as it shows on doenets.lk (2025 layout), with made-up values.
  const box = [
    "Examination", "G.C.E.(A/L) EXAMINATION-(After Rescrutiny)", "Year", "2025", "Name", "TEST STUDENT NAME",
    "Index Number", "1234567", "NIC Number", "200600000000", "District Rank", "5", "Island Rank", "321",
    "Z-Score", "1.2345", "Subject Stream", "BIOSYSTEMS TECHNOLOGY",
    "INFORMATION & COMMUNICATION TECHNOLOGY", "A", "BIO SYSTEMS TECHNOLOGY", "B", "SCIENCE FOR TECHNOLOGY", "C",
    "COMMON GENERAL TEST", "055", "GENERAL ENGLISH", "S",
  ].join("\n");

  it("reads every field", () => {
    const r = parseDoenetsText(box, "200600000000");
    expect(r).toMatchObject({
      doeName: "TEST STUDENT NAME",
      examIndexNumber: "1234567",
      nic: "200600000000",
      stream: "Bio Systems Technology",
      zScore: 1.2345,
      districtRank: 5,
      islandRank: 321,
      ictGrade: "A",
      generalEnglishGrade: "S",
      commonGeneralTest: "055",
      nicMismatch: false,
    });
    expect(r.subjects).toHaveLength(3);
  });

  it("is used only for the student whose NIC it shows", () => {
    expect(helperResultProblem(box, "200600000000")).toBeNull();
    expect(helperResultProblem(box, "200611111111")).toMatch(/is for NIC 200600000000, not 200611111111/);
    expect(helperResultProblem(box.replace("NIC Number\n200600000000\n", ""), "200600000000")).toMatch(/has no NIC/);
  });
});
