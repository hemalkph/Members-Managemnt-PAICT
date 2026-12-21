// Pure parser for G.C.E. (A/L) result text copied from https://www.doenets.lk/examresults.
// Handles desktop full-page copy (Ctrl+A -> Ctrl+C), table copy, tab-separated lines,
// colon-separated lines, AND mobile Chrome/Safari two-line pastes ("Label\nValue").

import { formatResultSummary, isIctSubjectName, type AlSubjectGrade } from "@/lib/al-results/types";

export type ParsedDoenetsResult = {
  doeName: string;
  examIndexNumber: string;
  nic: string;
  stream: string;
  zScore: number | null;
  districtRank: number | null;
  islandRank: number | null;
  subjects: AlSubjectGrade[];
  ictGrade: string;
  generalEnglishGrade: string;
  commonGeneralTest: string;
  resultSummary: string;
  /** Number of meaningful structured fields extracted (helps show parse feedback). */
  fieldsDetected: number;
  /** True if the pasted NIC differs from the open student's NIC. */
  nicMismatch: boolean;
  warnings: string[];
};

const VALID_GRADES = new Set(["A", "B", "C", "S", "F", "AB", "W", "X"]);

const STREAM_CANONICAL: [RegExp, string][] = [
  [/\bENGINEERING\s+TECH/i, "Engineering Technology"],
  [/\bBIO\s*-?\s*SYSTEMS?\s+TECH/i, "Bio Systems Technology"],
  [/\bPHYSICAL\s+SCIENCE/i, "Physical Science"],
  [/\bBIOLOGICAL\s+SCIENCE/i, "Biological Science"],
  [/\bCOMMERCE\b/i, "Commerce"],
  [/\bARTS?\b/i, "Arts"],
  [/\bCOMMON\b/i, "Common"],
];

// Lines that are boilerplate / page chrome from doenets.lk and should never be treated as subjects.
const NOISE_LINE_RE =
  /^(department of examinations|sri lanka|g\.?c\.?e\.?|examination|year|name|student name|index|nic|z[\s-]*score|district rank|island rank|subject stream|stream|syllabus|subject|grade|result|results|print|back|home|copyright|disclaimer|note:|for official|verify|all rights|search|check another|www\.doenets)/i;

function canonicalizeStream(raw: string): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned || /^[-–—]+$|^n\/?a$/i.test(cleaned)) return "";
  for (const [re, name] of STREAM_CANONICAL) {
    if (re.test(cleaned)) return name;
  }
  // Title-case unknown stream cleanly.
  return cleaned
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function parseRank(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned || /^[-–—]+$|^n\/?a$|^absent$|^ab$/i.test(cleaned)) return null;
  // Often looks like "14", "1,234", "14 (NEW)", "285 (OLD)"
  const m = cleaned.match(/^([0-9][0-9,]{0,7})/);
  if (!m) return null;
  const n = parseInt(m[1].replace(/,/g, ""), 10);
  if (!Number.isFinite(n) || n < 1 || n > 500_000) return null;
  return n;
}

function parseZScore(raw: string): number | null {
  // doenets.lk drops the leading zero ("-.3295") and may use a typographic minus.
  const cleaned = raw.trim().replace(/^[\u2212\u2013\u2014]/, "-");
  if (!cleaned || /^[-–—]+$|^n\/?a$|^absent$|^ab$|^withheld$/i.test(cleaned)) return null;
  const m = cleaned.match(/^([+-]?(?:\d(?:\.\d{1,4})?|\.\d{1,4}))/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n < -5 || n > 5) return null;
  return Math.round(n * 10000) / 10000;
}

function normalizeNic(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^0-9VX]/g, "");
  if (/^\d{12}$/.test(cleaned) || /^\d{9}[VX]$/.test(cleaned)) return cleaned;
  return "";
}

function cleanSubjectName(raw: string): string {
  return raw
    .replace(/^\d{1,3}\s*[-.:]?\s+/, "") // leading DoE subject code e.g. "20  INFORMATION & COMMUNICATION..."
    .replace(/\s*[-–—:]\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isGeneralEnglish(name: string): boolean {
  const upper = name.toUpperCase();
  return /\bGENERAL\s+ENGLISH\b/.test(upper);
}

function isCommonGeneralTest(name: string): boolean {
  const upper = name.toUpperCase();
  return /\bCOMMON\s+GENERAL\s+TEST\b/.test(upper) || /\bGENERAL\s+TEST\b/.test(upper);
}

function isLikelySubjectName(name: string): boolean {
  if (name.length < 3 || name.length > 90) return false;
  if (!/[A-Za-z]{3,}/.test(name)) return false;
  if (NOISE_LINE_RE.test(name)) return false;
  if (/^\d+$/.test(name)) return false;
  return true;
}

/**
 * Extract a labeled value either inline ("Label: Value" / "Label\tValue" / "Label   Value")
 * or from the very next non-empty line ("Label\nValue").
 */
function extractLabeled(lines: string[], labelRe: RegExp): string {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Inline match: label followed by ":", "-", tab, or 2+ spaces, then value.
    const inline = line.match(new RegExp(`^${labelRe.source}\\s*(?:[:\\-–—\\t]+|\\s{2,})\\s*(.+)$`, "i"));
    if (inline && inline[1]?.trim()) {
      return inline[1].trim();
    }
    // Single-space inline for compact labels like "Index Number 1234567" or "Z-Score 1.8452"
    const loose = line.match(new RegExp(`^${labelRe.source}\\s+(.+)$`, "i"));
    if (loose && loose[1]?.trim()) {
      const val = loose[1].trim();
      // Guard against matching a longer heading that merely starts with the label.
      if (!/^(number|no|no\.|rank|stream|score|name|result|results|grade)\b/i.test(val)) {
        return val;
      }
    }
    // Two-line mobile paste: line is ONLY the label (optional colon), next line is the value.
    if (new RegExp(`^${labelRe.source}\\s*[:\\-–—]?$`, "i").test(line) && i + 1 < lines.length) {
      const next = lines[i + 1].trim();
      if (next && !NOISE_LINE_RE.test(next)) {
        return next;
      }
    }
  }
  return "";
}

/**
 * Parse pasted result sheet text from doenets.lk/examresults into structured A/L result fields.
 * Optionally pass `expectedNic` to flag when the pasted result belongs to a different NIC.
 */
export function parseDoenetsText(raw: string, expectedNic?: string | null): ParsedDoenetsResult {
  const normalizedRaw = (raw ?? "").replace(/\r\n?/g, "\n");
  const lines = normalizedRaw
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const warnings: string[] = [];

  const doeNameRaw = extractLabeled(lines, /(?:candidate(?:'s)?\s+name|student(?:'s)?\s+name|full\s+name|name)/);
  const doeName = doeNameRaw.replace(/^[:\-–—\s]+/, "").trim();

  const indexRaw = extractLabeled(lines, /(?:index\s*(?:number|no\.?)?)/);
  const indexMatch = indexRaw.match(/\b(\d{6,10})\b/);
  const examIndexNumber = indexMatch ? indexMatch[1] : "";

  const nicRaw = extractLabeled(lines, /(?:n\.?i\.?c\.?\s*(?:number|no\.?)?|national\s+identity\s+card(?:\s+no\.?)?)/);
  let nic = normalizeNic(nicRaw);
  // Fallback: look for a standalone NIC token if labeled lookup missed it.
  if (!nic) {
    const anyNic = normalizedRaw.match(/\b((?:19|20)\d{10}|\d{9}[VXvx])\b/);
    if (anyNic) nic = normalizeNic(anyNic[1]);
  }

  const streamRaw = extractLabeled(lines, /(?:subject\s+stream|stream)/);
  const stream = canonicalizeStream(streamRaw);

  const zRaw = extractLabeled(lines, /(?:z[\s-]*score)/);
  const zScore = parseZScore(zRaw);

  const drRaw = extractLabeled(lines, /(?:district\s+rank)/);
  const districtRank = parseRank(drRaw);

  const irRaw = extractLabeled(lines, /(?:island\s+rank)/);
  const islandRank = parseRank(irRaw);

  // Extract subjects, General English, and Common General Test.
  const subjects: AlSubjectGrade[] = [];
  const seenSubjects = new Set<string>();
  let generalEnglishGrade = "";
  let commonGeneralTest = "";
  let ictGrade = "";

  const addParsedSubject = (rawName: string, rawVal: string) => {
    const name = cleanSubjectName(rawName);
    const val = rawVal.trim().toUpperCase();
    if (!name) return;

    if (isCommonGeneralTest(name)) {
      const m = val.match(/^(\d{1,3}|AB|ABSENT|W|X)$/i);
      if (m) {
        commonGeneralTest = m[1].toUpperCase() === "ABSENT" ? "AB" : m[1].toUpperCase();
      }
      return;
    }

    if (isGeneralEnglish(name)) {
      const g = val === "ABSENT" ? "AB" : val;
      if (VALID_GRADES.has(g)) generalEnglishGrade = g;
      return;
    }

    if (!isLikelySubjectName(name)) return;
    const g = val === "ABSENT" ? "AB" : val;
    if (!VALID_GRADES.has(g)) return;

    const dedupeKey = name.toUpperCase();
    if (seenSubjects.has(dedupeKey)) return;
    seenSubjects.add(dedupeKey);

    subjects.push({ name, grade: g });
    if (isIctSubjectName(name) && !ictGrade) {
      ictGrade = g;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Pattern 1: Tab-separated (browser table copy): "INFORMATION & COMMUNICATION TECHNOLOGY\tA"
    // or "20\tINFORMATION & COMMUNICATION TECHNOLOGY\tA"
    if (line.includes("\t")) {
      const cols = line
        .split("\t")
        .map((c) => c.trim())
        .filter(Boolean);
      if (cols.length >= 2) {
        const last = cols[cols.length - 1];
        const namePart = cols.length >= 3 && /^\d{1,3}$/.test(cols[0]) ? cols[1] : cols[cols.length - 2];
        if (/^(?:[ABCSFWX]|AB|ABSENT|\d{1,3})$/i.test(last)) {
          addParsedSubject(namePart, last);
          continue;
        }
      }
    }

    // Pattern 2: Inline with separator (2+ spaces, colon, or dash):
    // "INFORMATION & COMMUNICATION TECHNOLOGY   A" or "COMMON GENERAL TEST : 072"
    const inlineSubj = line.match(/^(.+?)(?:\s*[:\-–—]\s*|\s{2,})([ABCSFWX]|AB|ABSENT|\d{1,3})$/i);
    if (inlineSubj) {
      addParsedSubject(inlineSubj[1], inlineSubj[2]);
      continue;
    }

    // Pattern 3: Single space before grade at end of uppercase/title subject line:
    // "INFORMATION & COMMUNICATION TECHNOLOGY A" or "COMMON GENERAL TEST 072"
    const singleSpaceSubj = line.match(/^([A-Za-z][A-Za-z0-9 &().,'/-]{2,85})\s+([ABCSFWX]|AB|ABSENT|\d{2,3})$/);
    if (singleSpaceSubj && !NOISE_LINE_RE.test(singleSpaceSubj[1])) {
      addParsedSubject(singleSpaceSubj[1], singleSpaceSubj[2]);
      continue;
    }

    // Pattern 4: Two-line mobile paste:
    // Line i: "INFORMATION & COMMUNICATION TECHNOLOGY"
    // Line i+1: "A" (or "072" for Common General Test)
    if (i + 1 < lines.length) {
      const next = lines[i + 1].trim();
      if (/^(?:[ABCSFWX]|AB|ABSENT|\d{1,3})$/i.test(next) && !NOISE_LINE_RE.test(line)) {
        if (isCommonGeneralTest(line) || isGeneralEnglish(line) || isLikelySubjectName(cleanSubjectName(line))) {
          addParsedSubject(line, next);
          i++; // consume grade line
          continue;
        }
      }
    }
  }

  const resultSummary = formatResultSummary(subjects);

  // Check NIC mismatch against open student (if both are valid NICs).
  const expectedNorm = normalizeNic(expectedNic ?? "");
  const nicMismatch = Boolean(expectedNorm && nic && expectedNorm !== nic);
  if (nicMismatch) {
    warnings.push(`Pasted NIC (${nic}) does not match this student's NIC (${expectedNorm}). Double-check before saving!`);
  }

  let fieldsDetected = 0;
  if (examIndexNumber) fieldsDetected++;
  if (doeName) fieldsDetected++;
  if (nic) fieldsDetected++;
  if (stream) fieldsDetected++;
  if (zScore !== null) fieldsDetected++;
  if (districtRank !== null) fieldsDetected++;
  if (islandRank !== null) fieldsDetected++;
  if (subjects.length > 0) fieldsDetected++;
  if (generalEnglishGrade) fieldsDetected++;
  if (commonGeneralTest) fieldsDetected++;

  if (fieldsDetected === 0 && lines.length > 0) {
    warnings.push("Could not detect DoE result fields. Copy the full result box from doenets.lk or fill the fields below.");
  }

  return {
    doeName,
    examIndexNumber,
    nic,
    stream,
    zScore,
    districtRank,
    islandRank,
    subjects,
    ictGrade,
    generalEnglishGrade,
    commonGeneralTest,
    resultSummary,
    fieldsDetected,
    nicMismatch,
    warnings,
  };
}
