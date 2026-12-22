import type {
  AlCheckStatus,
  AlNicStatus,
  AlResultSource,
  AlShyBucket,
  AlSubmissionStatus,
} from "@/lib/supabase/database.types";
import { whatsAppLink } from "@/lib/tasks/whatsapp";

export type { AlCheckStatus, AlNicStatus, AlResultSource, AlShyBucket, AlSubmissionStatus };

export type AlSubjectGrade = {
  name: string;
  grade: string;
};

export type AlQualityPreset = "quality" | "strict" | "enrolled" | "all";

export const AL_GRADES = ["A", "B", "C", "S", "F", "AB", "W", "X"] as const;
export type AlGrade = (typeof AL_GRADES)[number];

export const AL_STREAMS = [
  "Engineering Technology",
  "Bio Systems Technology",
  "Physical Science",
  "Biological Science",
  "Commerce",
  "Arts",
  "Common",
] as const;

export const AL_DISTRICTS = [
  "Ampara",
  "Anuradhapura",
  "Badulla",
  "Batticaloa",
  "Colombo",
  "Galle",
  "Gampaha",
  "Hambantota",
  "Jaffna",
  "Kalutara",
  "Kandy",
  "Kegalle",
  "Kilinochchi",
  "Kurunegala",
  "Mannar",
  "Matale",
  "Matara",
  "Moneragala",
  "Mullaitivu",
  "Nuwara Eliya",
  "Polonnaruwa",
  "Puttalam",
  "Ratnapura",
  "Trincomalee",
  "Vavuniya",
] as const;

export const DOENETS_RESULTS_URL = "https://www.doenets.lk/examresults";

export const CHECK_STATUS_META: Record<
  AlCheckStatus,
  { label: string; shortLabel: string; tone: "muted" | "info" | "success" | "warning" | "destructive" }
> = {
  pending: { label: "Not checked", shortLabel: "Pending", tone: "muted" },
  in_progress: { label: "Checking now", shortLabel: "Checking", tone: "info" },
  found: { label: "Result found", shortLabel: "Found", tone: "success" },
  not_found: { label: "Not found on DoE", shortLabel: "Not found", tone: "warning" },
  need_index: { label: "Need Index / NIC", shortLabel: "Need NIC", tone: "warning" },
  called: { label: "Contacted", shortLabel: "Contacted", tone: "info" },
  no_answer: { label: "No answer", shortLabel: "No answer", tone: "warning" },
  wrong_number: { label: "Wrong number", shortLabel: "Wrong no.", tone: "destructive" },
  skipped: { label: "Skipped / N/A", shortLabel: "Skipped", tone: "muted" },
};

export const SHY_META: Record<AlShyBucket, { label: string; shortLabel: string; order: number }> = {
  "1st": { label: "1st shy", shortLabel: "1st", order: 1 },
  "2nd": { label: "2nd shy", shortLabel: "2nd", order: 2 },
  "3rd": { label: "3rd shy", shortLabel: "3rd", order: 3 },
  older: { label: "Older attempt", shortLabel: "Older", order: 4 },
  early: { label: "Younger batch", shortLabel: "Early", order: 5 },
  unknown: { label: "Unknown", shortLabel: "?", order: 6 },
};

export const NIC_STATUS_META: Record<AlNicStatus, { label: string; hint: string }> = {
  valid: { label: "Valid NIC", hint: "Student-age NIC ready to check on doenets.lk" },
  parent_nic: { label: "Parent NIC", hint: "Birth year looks like a parent's NIC, check the student's NIC or index" },
  invalid: { label: "Invalid NIC", hint: "NIC format has a typo or wrong length" },
  missing: { label: "No NIC", hint: "No NIC on the LMS profile, ask for the index or NIC on WhatsApp" },
};

export const QUALITY_PRESETS: { key: AlQualityPreset; label: string; description: string }[] = [
  { key: "quality", label: "Bought + came to class", description: "Enrolled & joined live / watched recordings / study hours" },
  { key: "strict", label: "Joined a live class", description: "Enrolled & at least 1 live session" },
  { key: "enrolled", label: "Bought a class", description: "Enrollments ≥ 1" },
  { key: "all", label: "All students", description: "Everyone imported in this campaign" },
];

export type AlCampaign = {
  id: string;
  examYear: number;
  title: string;
  publicToken: string;
  /** The no-login progress page link; null while it's off. */
  progressToken: string | null;
  /** Whoever holds the progress link can open a student and see their phone and WhatsApp numbers. */
  progressContacts: boolean;
  /** Whoever holds the progress link can call students from it. Works only while the numbers are shown. */
  progressCalling: boolean;
  publicFormOpen: boolean;
  sourceFileName: string;
  importedAt: string | null;
  rawRowCount: number;
  duplicatesMerged: number;
  /** '' means the built-in message (see lib/al-results/message.ts). */
  whatsappMessage: string;
};

export type AlStudent = {
  id: string;
  campaignId: string;
  studentKey: string;
  fullName: string;
  email: string;
  alternateEmails: string[];
  nic: string;
  nicStatus: AlNicStatus;
  alternateNics: string[];
  mobile: string;
  mobileNorm: string | null;
  whatsapp: string;
  whatsappNorm: string | null;
  dateOfBirth: string | null;
  gender: string;
  district: string;
  school: string;
  institute: string;
  address: string;
  lmsStudentIndex: string;
  joinedDate: string;
  shyBucket: AlShyBucket;
  birthYear: number | null;
  enrollments: number;
  liveSessions: number;
  recordingsWatched: number;
  studyHours: number;
  papersWritten: number;
  mergedCount: number;
  sourceExamYear: string;
  assignedTo: string | null;
  assignedAt: string | null;
  checkStatus: AlCheckStatus;
  followupNotes: string;
  lastContactedAt: string | null;
  messagedAt: string | null;
  consentAt: string | null;
  resultSource: AlResultSource | null;
  examIndexNumber: string;
  doeName: string;
  stream: string;
  ictGrade: string;
  subjects: AlSubjectGrade[];
  generalEnglishGrade: string;
  commonGeneralTest: string;
  zScore: number | null;
  districtRank: number | null;
  islandRank: number | null;
  resultSummary: string;
  rawResultPaste: string;
  resultVerified: boolean;
  checkedBy: string | null;
  checkedAt: string | null;
  /** When "Check again" last cleared the result; null once it is brought back. */
  resultResetAt: string | null;
  updatedAt: string;
};

export type AlResultSubmission = {
  id: string;
  campaignId: string;
  matchedStudentId: string | null;
  status: AlSubmissionStatus;
  studentName: string;
  nic: string;
  phone: string;
  phoneNorm: string | null;
  email: string;
  school: string;
  district: string;
  examIndexNumber: string;
  stream: string;
  ictGrade: string;
  subjects: AlSubjectGrade[];
  generalEnglishGrade: string;
  commonGeneralTest: string;
  zScore: number | null;
  districtRank: number | null;
  islandRank: number | null;
  resultSummary: string;
  rawResultPaste: string;
  studentMessage: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string;
  createdAt: string;
};

export type AlTeamMember = {
  id: string;
  fullName: string;
  isAdmin: boolean;
  /** Added to this batch from the page; only claims students and adds results. */
  isHelper: boolean;
};

/** Class enrolment exports have no LMS activity, so the activity filters would hide everyone. */
export function defaultAlPreset(students: Pick<AlStudent, "enrollments">[]): AlQualityPreset {
  return students.some((s) => s.enrollments > 0) ? "quality" : "all";
}

export function matchesQualityPreset(
  s: Pick<AlStudent, "enrollments" | "liveSessions" | "recordingsWatched" | "studyHours">,
  preset: AlQualityPreset,
): boolean {
  switch (preset) {
    case "quality":
      return s.enrollments > 0 && s.liveSessions + s.recordingsWatched + s.studyHours > 0;
    case "strict":
      return s.enrollments > 0 && s.liveSessions > 0;
    case "enrolled":
      return s.enrollments > 0;
    case "all":
      return true;
  }
}

export function isResultRecorded(s: Pick<AlStudent, "checkStatus" | "ictGrade" | "subjects" | "resultSummary" | "zScore">): boolean {
  return (
    s.checkStatus === "found" ||
    Boolean(s.ictGrade) ||
    s.subjects.length > 0 ||
    Boolean(s.resultSummary.trim()) ||
    s.zScore !== null
  );
}

/** Build a compact summary like "2A 1B" or "3A" from core A/L subject grades. */
export function formatResultSummary(subjects: AlSubjectGrade[]): string {
  const grades = subjects
    .map((s) => s.grade.trim().toUpperCase())
    .filter((g) => g && g !== "-");
  if (grades.length === 0) return "";
  const order = ["A", "B", "C", "S", "F", "AB", "W", "X"];
  const counts = new Map<string, number>();
  for (const g of grades) {
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  const parts: string[] = [];
  for (const g of order) {
    const c = counts.get(g);
    if (c) parts.push(`${c}${g}`);
  }
  for (const [g, c] of counts) {
    if (!order.includes(g)) parts.push(`${c}${g}`);
  }
  return parts.join(" ");
}

/** Detect whether a subject name refers to A/L ICT. */
export function isIctSubjectName(name: string): boolean {
  const clean = name.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  if (!clean) return false;
  return (
    clean === "ICT" ||
    clean === "I C T" ||
    clean.includes("INFORMATION COMMUNICATION TECHNOLOGY") ||
    clean.includes("INFORMATION AND COMMUNICATION TECHNOLOGY") ||
    clean.includes("INFO COMM TECH") ||
    /\bICT\b/.test(clean)
  );
}

/** Build the public student self-submission link for a campaign. */
export function publicAlResultsUrl(siteUrl: string, token: string): string {
  return `${siteUrl.replace(/\/$/, "")}/al-results/${token}`;
}

/** The no-login progress page for one batch. */
export function alProgressUrl(siteUrl: string, token: string): string {
  return `${siteUrl.replace(/\/$/, "")}/al-results/progress/${token}`;
}

/** Pre-filled WhatsApp message asking a student to share their A/L result via the PAICT link. */
export function buildAlWhatsAppMessage(args: {
  studentName: string;
  examYear: number;
  publicUrl?: string | null;
  kind?: "request_result" | "congrats";
  ictGrade?: string;
}): string {
  const firstName = args.studentName.trim().split(/\s+/)[0] || "Student";
  if (args.kind === "congrats" && args.ictGrade) {
    return [
      `🎉 සුභ පැතුම් ${firstName}!`,
      `PA ICT ${args.examYear} A/L ICT සඳහා ඔබ ලබාගත් "${args.ictGrade}" සාමාර්ථයට අපේ හෘදයාංගම සුභ පැතුම්! 🌟`,
      `ඔබේ ඉදිරි විශ්වවිද්‍යාල සහ අනාගත ගමන සාර්ථක වේවා! 🙏`,
    ].join("\n\n");
  }
  const lines = [
    `ආයුබෝවන් ${firstName}! 👋`,
    `PA ICT ${args.examYear} A/L ප්‍රතිඵල එකතු කිරීම සඳහා ඔබේ A/L ප්‍රතිඵල (හෝ විභාග අංකය / NIC) පහත සබැඳිය හරහා ඉක්මනින් යොමු කරන්න:`,
  ];
  if (args.publicUrl) lines.push(`🔗 ${args.publicUrl}`);
  lines.push(`ඔබේ ප්‍රතිඵලය මෙහි WhatsApp පණිවිඩයකින්ද එවිය හැක. ස්තූතියි! 🙏`);
  return lines.join("\n\n");
}

export function alWhatsAppUrl(phoneDigits: string, message: string): string {
  return whatsAppLink(phoneDigits, message);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isCampaignToken(value: string): boolean {
  return UUID_RE.test(value.trim());
}

/** How a grade reads on a grade tile: A leads, F fails, a blank or other mark shows nothing. */
export function gradeTone(grade: string): "top" | "pass" | "fail" | "none" {
  if (grade === "A") return "top";
  if (grade === "B" || grade === "C" || grade === "S") return "pass";
  if (grade === "F") return "fail";
  return "none";
}
