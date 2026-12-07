import type { PaperFileTag, PaperStageName } from "@/lib/supabase/database.types";

// Shared by server and client code (no secrets here).

export type StageMeta = {
  stage: PaperStageName;
  label: string;
  /** Who usually does it. */
  description: string;
  /** What the owner does, shown on "It's your turn". */
  howTo: string;
  /** Only needed when the paper is also in English. */
  english?: boolean;
  /** Default work days, counted from the physical-centre exam day (a Wednesday). */
  startOffset: number;
  dueOffset: number;
};

/**
 * The weekly flow. Exam day = Wednesday, when physical centres write the paper.
 *   Create Mon–Fri (week before) → Type set (Sinhala) + Convert Sat–Sun →
 *   Type set (English) Mon → Reviews Mon–Tue → Correct & hand over Tue → exam Wed.
 */
export const STAGES: StageMeta[] = [
  {
    stage: "create_si",
    label: "Create (Sinhala)",
    description: "Paper creating team writes the paper",
    howTo:
      "Write the Sinhala paper and upload it here with its images. Mark the file the type setters should use as the correct paper.",
    startOffset: -9,
    dueOffset: -5,
  },
  {
    stage: "typeset_si",
    label: "Type set (Sinhala)",
    description: "Type and lay out the Sinhala paper",
    howTo: "Type set the Sinhala paper and upload it here. When you mark it done, add your page count in My work.",
    startOffset: -4,
    dueOffset: -3,
  },
  {
    stage: "convert",
    label: "Convert to English",
    description: "Conversion team makes the English version",
    howTo: "Convert the paper to English (2 days at most) and upload the English draft here for English type setting. Then add your page count in My work.",
    english: true,
    startOffset: -4,
    dueOffset: -3,
  },
  {
    stage: "typeset_en",
    label: "Type set (English)",
    description: "Type and lay out the English paper",
    howTo: "Type set the English paper and upload it here. When you mark it done, add your page count in My work.",
    english: true,
    startOffset: -2,
    dueOffset: -2,
  },
  {
    stage: "review_si",
    label: "Review (Sinhala)",
    description: "Paper creator checks the type set paper",
    howTo:
      "Download the type set Sinhala paper, write your corrections below (or upload a marked PDF), then mark your stage done.",
    startOffset: -2,
    dueOffset: -1,
  },
  {
    stage: "review_en",
    label: "Review (English)",
    description: "Converter checks the English paper",
    howTo:
      "Download the type set English paper, write your corrections below (or upload a marked PDF), then mark your stage done.",
    english: true,
    startOffset: -2,
    dueOffset: -1,
  },
  {
    stage: "handover",
    label: "Correct & hand over",
    description: "Type setter fixes it and uploads the final PDFs",
    howTo:
      "Make the reviewers' corrections, upload the final PDF(s) here – they are kept for everyone – share them in the WhatsApp groups, then mark done.",
    startOffset: -1,
    dueOffset: -1,
  },
  {
    stage: "scheme",
    label: "Make marking scheme",
    description: "Paper creator writes the marking scheme",
    howTo: "Write the marking scheme for this paper and upload it here (due within 2 weeks of the exam).",
    startOffset: 0,
    dueOffset: 14,
  },
  {
    stage: "scheme_rewrite",
    label: "Rewrite marking scheme",
    description: "Marking team rewrites it clearly",
    howTo: "Download the marking scheme, rewrite it clearly and upload the final version here.",
    startOffset: 14,
    dueOffset: 17,
  },
  {
    stage: "scheme_en",
    label: "Translate marking scheme",
    description: "Translation team makes the English scheme (optional)",
    howTo: "Translate the marking scheme to English and upload it here. Then add your page count in My work.",
    english: true,
    startOffset: 14,
    dueOffset: 17,
  },
  {
    stage: "mark",
    label: "Mark",
    description: "Mark the answer scripts (optional)",
    howTo: "Mark the answer scripts after the exam.",
    startOffset: 1,
    dueOffset: 7,
  },
];

export const STAGE_LABEL = Object.fromEntries(STAGES.map((s) => [s.stage, s.label])) as Record<PaperStageName, string>;
export const STAGE_META = Object.fromEntries(STAGES.map((s) => [s.stage, s])) as Record<PaperStageName, StageMeta>;

export const PAPERS_BUCKET = "papers";

/** Where each stage gets its work from (shown as "Get the work from the stage before"). */
export const STAGE_INPUTS: Record<PaperStageName, PaperStageName[]> = {
  create_si: [],
  typeset_si: ["create_si"],
  convert: ["create_si"],
  typeset_en: ["convert"],
  review_si: ["typeset_si"],
  review_en: ["typeset_en"],
  handover: ["typeset_si", "typeset_en", "review_si", "review_en"],
  scheme: ["handover"],
  scheme_rewrite: ["scheme"],
  scheme_en: ["scheme"],
  mark: [],
};

/** The stages that use a stage's work (STAGE_INPUTS reversed; mirrored by public.next_paper_stages). */
export function nextStages(stage: PaperStageName): PaperStageName[] {
  return (Object.keys(STAGE_INPUTS) as PaperStageName[]).filter((s) => STAGE_INPUTS[s].includes(stage));
}

/** What a shared file is. Kept in step with paper_files_tag_check. */
export const FILE_TAGS: { tag: PaperFileTag; label: string }[] = [
  { tag: "paper", label: "Question paper" },
  { tag: "corrected", label: "Corrected paper" },
  { tag: "images", label: "Images" },
  { tag: "answers", label: "Answers" },
  { tag: "marked", label: "Marked PDF" },
  { tag: "source", label: "Source file" },
  { tag: "final", label: "Final PDF" },
  { tag: "other", label: "Other" },
];
export const FILE_TAG_LABEL = Object.fromEntries(FILE_TAGS.map((t) => [t.tag, t.label])) as Record<
  PaperFileTag,
  string
>;

/** Files the browser can show as a picture. */
export const IMAGE_FILE = /\.(png|jpe?g|gif|webp|svg|heic|tiff?)$/i;

/** A file name typed by a person, with the original file's extension kept (".pdf", ".jpg"…). */
export function withExtension(name: string, original: string): string {
  const clean = name.trim() || original;
  const ext = /\.[a-z0-9]{1,8}$/i.exec(original)?.[0] ?? "";
  return (ext && !clean.toLowerCase().endsWith(ext.toLowerCase()) ? `${clean}${ext}` : clean).slice(-200);
}

/** Tags that can be "the correct paper" by default when uploaded. */
export const PAPER_TAGS: PaperFileTag[] = ["paper", "corrected", "final", "answers", "marked"];

/** A sensible first tag for a new file: images by extension, otherwise by stage. */
export function defaultFileTag(stage: PaperStageName, fileName: string): PaperFileTag {
  if (IMAGE_FILE.test(fileName)) return "images";
  if (stage === "review_si" || stage === "review_en") return "marked";
  if (stage === "handover") return "final";
  if (stage === "scheme" || stage === "scheme_rewrite" || stage === "scheme_en") return "answers";
  return "paper";
}

/** Stages whose files are the paper's final outputs: kept by the clean-up and open to every member. */
export const FINAL_STAGES: PaperStageName[] = ["handover", "scheme", "scheme_rewrite", "scheme_en"];
/** Stages shown in the Paper library (latest version each): the reviewed papers and the final outputs. Kept by the clean-up. */
export const LIBRARY_STAGES: PaperStageName[] = ["typeset_si", "typeset_en", ...FINAL_STAGES];
/** The marking-scheme stages (only on the paper that completes a full paper). */
export const SCHEME_STAGES: PaperStageName[] = ["scheme", "scheme_rewrite", "scheme_en"];

/** Paper stages paid per page: when done, the owner gets a ready-made work entry (they add the pages). */
export const PAID_PAGE_STAGES: PaperStageName[] = ["typeset_si", "typeset_en", "convert", "scheme_en"];

export type PaperMedium = "si" | "both";
export type PaperPart = "mcq" | "essay" | "full";

export const MEDIUM_LABEL: Record<PaperMedium, string> = { si: "Sinhala", both: "Sinhala + English" };
export const PART_LABEL: Record<PaperPart, string> = { mcq: "MCQ", essay: "SE & Essay", full: "Full paper" };

// ---------------------------------------------------------------- dates
const DAY = 86_400_000;

/** "YYYY-MM-DD" plus n days. */
export function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday. */
function weekday(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay();
}

/**
 * The exam Wednesday that a paper started today would be ready for:
 * Monday or Tuesday → next week's Wednesday; later in the week → the one after.
 */
export function defaultExamDay(today: string): string {
  const d = weekday(today);
  const monday = addDays(today, d === 0 ? -6 : 1 - d);
  return addDays(monday, d >= 1 && d <= 2 ? 9 : 16);
}

/**
 * The exam day for the next new paper: the Wednesday after the last paper
 * already planned (one paper a week), but never earlier than defaultExamDay.
 */
export function nextExamDay(today: string, plannedExamDays: (string | null)[]): string {
  const earliest = defaultExamDay(today);
  const latest = plannedExamDays.filter((d): d is string => Boolean(d)).sort().at(-1);
  if (!latest) return earliest;
  const next = addDays(latest, 7);
  return next > earliest ? next : earliest;
}

/** Admin-set start / due days (from the exam day) that replace a stage's defaults for new papers. */
export type StageOffsets = Partial<Record<PaperStageName, { start: number; due: number }>>;

/** The stages that must be done before the exam (the countdown judges only these). */
export const PRE_EXAM_STAGES: PaperStageName[] = [
  "create_si",
  "typeset_si",
  "convert",
  "typeset_en",
  "review_si",
  "review_en",
  "handover",
];

/** A stage's start / due days from the exam day, with any admin override. */
export function stageOffsets(stage: PaperStageName, offsets: StageOffsets = {}): { start: number; due: number } {
  const meta = STAGE_META[stage];
  return offsets[stage] ?? { start: meta.startOffset, due: meta.dueOffset };
}

/** Default start and due date of every stage for an exam day (admin overrides first). */
export function defaultSchedule(
  examDay: string,
  offsets: StageOffsets = {},
): Record<PaperStageName, { start: string; due: string }> {
  return Object.fromEntries(
    STAGES.map((s) => {
      const o = stageOffsets(s.stage, offsets);
      return [s.stage, { start: addDays(examDay, o.start), due: addDays(examDay, o.due) }];
    }),
  ) as Record<PaperStageName, { start: string; due: string }>;
}

/** Physical centres are one paper ahead: online students write it a week later. */
export function onlineExamDay(examDay: string): string {
  return addDays(examDay, 7);
}

// ---------------------------------------------------------------- views
export type StageStatus = "waiting" | "in_progress" | "done" | "skipped";

export type StageView = {
  id: string;
  stage: PaperStageName;
  position: number;
  ownerId: string | null;
  ownerName: string | null;
  startDate: string | null;
  dueDate: string | null;
  link: string | null;
  status: StageStatus;
  completedAt: string | null;
  /** When the stage became the owner's turn. */
  startedAt: string | null;
  /** Picked start / due times (null = whole day). */
  startAt: string | null;
  dueAt: string | null;
  overdue: boolean;
};

export type PaperView = {
  id: string;
  title: string;
  kind: "paper" | "tute";
  medium: PaperMedium;
  part: PaperPart;
  examDay: string | null;
  examId: string | null;
  examLabel: string | null;
  notes: string | null;
  status: "in_progress" | "done" | "cancelled";
  lmsLink: string | null;
  physicalLink: string | null;
  handedOverAt: string | null;
  /** Draft files were deleted by the automatic clean-up. */
  filesClearedAt: string | null;
  filesClearedCount: number | null;
  createdAt: string;
  completedAt: string | null;
  stages: StageView[];
  /** Stages with a work link. */
  linkCount: number;
};

/** Stepper steps for a paper. */
export function paperSteps(stages: StageView[], formatDue: (d: string) => string) {
  return stages.map((s) => ({
    key: s.stage,
    label: STAGE_LABEL[s.stage] ?? s.stage,
    state:
      s.status === "done"
        ? ("done" as const)
        : s.status === "skipped"
          ? ("skipped" as const)
          : s.status === "in_progress"
            ? s.overdue
              ? ("overdue" as const)
              : ("active" as const)
            : ("waiting" as const),
    hint:
      s.status === "skipped"
        ? "Skipped"
        : [s.ownerName ?? (s.status === "done" ? null : "No owner"), s.status !== "done" && s.dueDate ? formatDue(s.dueDate) : null]
            .filter(Boolean)
            .join(" · ") || undefined,
  }));
}

/** Where a paper is: stages that count (not skipped) in order, how many are done, which are under way, and one stage's place. */
export function paperRoute<T extends { stage: PaperStageName; status: StageStatus; position: number }>(
  stages: T[],
  mine?: PaperStageName | null,
) {
  const live = stages.filter((s) => s.status !== "skipped").sort((a, b) => a.position - b.position);
  return {
    live,
    total: live.length,
    done: live.filter((s) => s.status === "done").length,
    now: live.filter((s) => s.status === "in_progress"),
    /** 1-based place of `mine` among the counted stages (0 when not on the route). */
    place: mine ? live.findIndex((s) => s.stage === mine) + 1 : 0,
  };
}

/** The medium a stage picks the final library paper for: a review, or a type setting whose review is skipped or unowned. */
export function finalPickMedium(
  stage: PaperStageName,
  stages: { stage: PaperStageName; status: StageStatus; ownerId: string | null }[],
): "si" | "en" | null {
  const medium = stage.endsWith("_si") ? "si" : stage.endsWith("_en") ? "en" : null;
  if (!medium || !(stage.startsWith("review_") || stage.startsWith("typeset_"))) return null;
  if (stage.startsWith("review_")) return medium;
  const review = stages.find((s) => s.stage === `review_${medium}`);
  return !review || review.status === "skipped" || !review.ownerId ? medium : null;
}
