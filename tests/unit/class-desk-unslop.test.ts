import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The class desk pages stay free of the usual tells. Each page task adds its folder here.
const FOLDERS = [
  "components/class-desk",
  "components/aceternity",
  "components/animate-ui/components/radix",
  "components/class-ops",
  "components/tutes",
  "components/fees",
  "components/animate-ui/components/texts",
];
const BANNED: [string, RegExp][] = [
  ["transition-all", /transition-all/],
  ["hover scale", /hover:scale/],
  ["pulse", /animate-pulse/],
  ["uppercase tracked label", /uppercase[^"]*tracking-|tracking-[^"]*uppercase/],
  ["bold weight", /font-(bold|extrabold|black)/],
  ["italic", /class(Name)?=["'`{][^"'`]*\bitalic\b/],
  ["dash placeholder", /["'>]\s*—\s*["'<]/],
  // JSX text or a string that ends a word with "!" ("Saved!"), not code like "!x" or "!==".
  ["exclamation in copy", />[^<>{}\n]*\w![^=<>{}\n]*<|["'`][^"'`\n]*\w!\s*["'`]/],
];
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });

// Shows WhatsApp's own _italic_ markup as WhatsApp draws it.
const ALLOWED = new Set(["components/fees/whatsapp-preview.tsx"]);

describe.each(FOLDERS)("%s stays unslopped", (folder) => {
  it.each(BANNED)("has no %s", (_name, re) => {
    const hits = files(folder).filter((f) => !ALLOWED.has(f) && re.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
