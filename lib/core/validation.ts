import { z } from "zod";
import { DRIVE_FILE_ID } from "@/lib/work/drive-videos";
import {
  MAX_FIELDS as MAX_TASK_FIELDS,
  MAX_OPTIONS as MAX_TASK_FIELD_OPTIONS,
  TASK_COLORS,
  TASK_ICON_NAMES,
} from "@/lib/tasks/types";
import { normalizeWaPhone } from "@/lib/fees/phone";
import { parseNic } from "@/lib/members/nic";
import { sheetLayoutSchema } from "@/lib/post/sheets";

// Shared by client forms (react-hook-form) and Server Actions.
// The server ALWAYS re-validates with these schemas.

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_ATTACHMENTS = 10;
export const MAX_LINKS = 10;
export const MAX_DRIVE_VIDEOS = 50;

const trimmed = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);

const optionalText = (max: number, label: string) =>
  z.string().trim().max(max, `${label} must be at most ${max} characters`);

const phone = (label: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || /^\+?[0-9][0-9 -]{7,17}$/.test(v), `Enter a valid ${label}`);

const NIC_MESSAGE = "Enter a valid NIC (e.g. 200212345678 or 991234567V)";

const nic = z
  .string()
  .trim()
  .toUpperCase()
  .refine((v) => v === "" || parseNic(v) !== null, NIC_MESSAGE);

const requiredNic = z
  .string()
  .trim()
  .toUpperCase()
  .min(1, "NIC is required")
  .refine((v) => parseNic(v) !== null, NIC_MESSAGE);

const requiredPhone = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .refine((v) => /^\+?[0-9][0-9 -]{7,17}$/.test(v), `Enter a valid ${label.toLowerCase()}`);

export const uuid = z.uuid("Invalid id");
export const monthKey = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a month");
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");

// ---------------------------------------------------------------- auth
export const loginSchema = z.object({
  email: z.email("Enter a valid email").trim().toLowerCase(),
  password: z.string().min(6, "Password must be at least 6 characters"),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const resetPasswordSchema = z
  .object({
    password: z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Passwords do not match", path: ["confirm"] });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

// ---------------------------------------------------------------- profile
// Members must fill in every field (a complete profile is required to log work).
export const profileSchema = z.object({
  full_name: trimmed(2, 120, "Full name"),
  phone: requiredPhone("Phone number"),
  whatsapp: requiredPhone("WhatsApp number"),
  nic: requiredNic,
});
export type ProfileInput = z.input<typeof profileSchema>;

export const avatarSchema = z.object({
  path: z.string().min(1).max(300),
});

// ---------------------------------------------------------------- bank
export const bankSchema = z.object({
  bank_name: trimmed(2, 80, "Bank name"),
  branch: trimmed(2, 80, "Branch"),
  account_holder: trimmed(2, 120, "Account holder name"),
  // Empty means "keep the saved number" when editing.
  account_number: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, ""))
    .refine((v) => v === "" || /^[0-9]{4,20}$/.test(v), "Account number must be 4–20 digits"),
});
export type BankInput = z.input<typeof bankSchema>;

// ---------------------------------------------------------------- submissions
export const attachmentInputSchema = z.object({
  storage_path: z.string().min(3).max(400),
  file_name: z.string().trim().min(1).max(200),
  mime_type: z.string().max(150).nullable(),
  size_bytes: z.number().int().min(1).max(MAX_ATTACHMENT_BYTES, "Each file must be 10 MB or smaller"),
});
export type AttachmentInput = z.infer<typeof attachmentInputSchema>;

export const submissionSchema = z.object({
  work_month: monthKey,
  role_id: z.uuid("Choose one of your roles"),
  /** Work type (rate category). Required when the role has rates; "" = none. */
  rate_item_id: z.union([z.uuid(), z.literal("")]),
  title: trimmed(2, 150, "Title"),
  description: optionalText(2000, "Description"),
  quantity: z
    .number({ error: "Enter a number" })
    .int("Use a whole number")
    .min(1, "Must be at least 1")
    .max(100000, "That number is too large"),
  date_done: isoDate,
  links: z
    .array(z.object({ url: z.url({ protocol: /^https?$/, error: "Enter a full link starting with https://" }) }))
    .max(MAX_LINKS, `Up to ${MAX_LINKS} links`),
  /** Optional tags: which exam/test and class centre, and the task it was for. */
  exam_id: z.union([z.uuid(), z.literal("")]).default(""),
  centre_id: z.union([z.uuid(), z.literal("")]).default(""),
  task_id: z.union([z.uuid(), z.literal("")]).default(""),
});
export type SubmissionInput = z.input<typeof submissionSchema>;

export const submissionActionSchema = submissionSchema.extend({
  attachments: z.array(attachmentInputSchema).max(MAX_ATTACHMENTS, `Up to ${MAX_ATTACHMENTS} files`),
  removed_attachment_ids: z.array(uuid).max(50).default([]),
  /** Google Drive videos the member picked (video roles): the full list for this entry. */
  drive_videos: z
    .array(z.string().regex(DRIVE_FILE_ID, "Invalid video"))
    .max(MAX_DRIVE_VIDEOS, `Up to ${MAX_DRIVE_VIDEOS} videos per entry`)
    .default([]),
});

/** Paper work draft: only the page count is entered. */
export const paperPagesSchema = z.object({
  task_id: uuid,
  pages: z
    .number({ error: "Enter the number of pages" })
    .int("Use a whole number")
    .min(1, "At least 1 page")
    .max(2000, "That's too many pages"),
});

// ---------------------------------------------------------------- review
export const reviewSchema = z
  .object({
    /** Each submission with the "last updated" time the reviewer saw: changed ones are skipped. */
    items: z
      .array(z.object({ id: uuid, seen: z.string().min(1).max(64) }))
      .min(1, "Select at least one submission")
      .max(200),
    decision: z.enum(["approved", "rejected", "pending"]),
    comment: optionalText(1000, "Comment"),
    /** Approve with a change: the corrected quantity for a single item. */
    quantity: z
      .number()
      .int("Use a whole number")
      .min(1, "Quantity must be more than 0")
      .max(100000, "That quantity is too large")
      .optional(),
  })
  .refine((v) => v.decision !== "rejected" || v.comment.length > 0, {
    message: "Please add a comment explaining why it was rejected",
    path: ["comment"],
  })
  .refine((v) => v.quantity === undefined || v.items.length === 1, {
    message: "Change one item at a time",
    path: ["quantity"],
  })
  .refine((v) => v.quantity === undefined || v.decision === "approved", {
    message: "Change the quantity only while approving",
    path: ["quantity"],
  })
  .refine((v) => v.quantity === undefined || v.decision !== "approved" || v.comment.length > 0, {
    message: "Say why the quantity changed",
    path: ["comment"],
  });
export type ReviewInput = z.input<typeof reviewSchema>;
export const reviewLimitSchema = z
  .number({ error: "Enter the number of hours" })
  .int("Use a whole number of hours")
  .min(1, "Pick between 1 and 168 hours")
  .max(168, "Pick between 1 and 168 hours");

// ---------------------------------------------------------------- members (admin)
const memberBase = z.object({
  full_name: trimmed(2, 120, "Full name"),
  phone: phone("phone number"),
  whatsapp: phone("WhatsApp number"),
  nic,
  role_ids: z.array(uuid).max(50),
  is_admin: z.boolean(),
  /** Paid from this month, or from next month (salary and work wait until then). */
  pay_start: z.enum(["this", "next"]).optional(),
});

export const memberCreateSchema = memberBase
  .extend({
    email: z.email("Enter a valid email").trim().toLowerCase(),
    mode: z.enum(["invite", "password"]),
    password: z.string(),
  })
  .refine((v) => v.mode === "invite" || (v.password.length >= 8 && v.password.length <= 72), {
    message: "Temporary password must be 8–72 characters",
    path: ["password"],
  });
export type MemberCreateInput = z.input<typeof memberCreateSchema>;

export const memberUpdateSchema = memberBase.extend({
  id: uuid,
  /** Page access choices (only saved when a main admin edits). Unknown pages are ignored. */
  page_access: z.record(z.string().max(40), z.enum(["edit", "view", "none"])).optional(),
});
export type MemberUpdateInput = z.input<typeof memberUpdateSchema>;

export const memberActiveSchema = z.object({ id: uuid, active: z.boolean() });

/** Admin-set password: at least 8 characters with upper case, lower case and a number. */
export const strongPassword = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(72, "Use at most 72 characters")
  .regex(/[A-Z]/, "Add an upper-case letter")
  .regex(/[a-z]/, "Add a lower-case letter")
  .regex(/[0-9]/, "Add a number");

export const adminResetPasswordSchema = z
  .object({ id: uuid, password: strongPassword, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "Passwords do not match", path: ["confirm"] });
export type AdminResetPasswordInput = z.input<typeof adminResetPasswordSchema>;

// ---------------------------------------------------------------- sections & roles (admin)
export const sectionSchema = z.object({
  id: uuid.optional(),
  name: trimmed(2, 60, "Section name"),
  description: optionalText(300, "Description"),
});
export type SectionInput = z.input<typeof sectionSchema>;

export const roleSchema = z.object({
  id: uuid.optional(),
  section_id: uuid,
  name: trimmed(2, 60, "Role name"),
  description: optionalText(300, "Description"),
});
export type RoleInput = z.input<typeof roleSchema>;

export const idSchema = z.object({ id: uuid });

/** Ready to log: a finished task's quantity, and hiding one version of a suggestion. */
export const taskQuantitySchema = z.object({
  task_id: uuid,
  quantity: z
    .number({ error: "Enter the quantity" })
    .int("Use a whole number")
    .min(1, "At least 1")
    .max(100000, "That's too many"),
});
export const suggestionDismissSchema = z.object({
  ref: z.string().regex(/^(paper|task|marking|video):[A-Za-z0-9_-]{1,100}$/),
  version: z.string().min(1).max(120),
});

// ---------------------------------------------------------------- pay rates (admin)
export const MAX_RATE = 10_000_000;

export const rateItemSchema = z.object({
  id: uuid.optional(),
  name: trimmed(1, 60, "Item name"),
  unit: trimmed(1, 20, "Unit"),
  price: z
    .number({ error: "Enter a price" })
    .min(0, "Price can't be negative")
    .max(MAX_RATE, "That price is too large")
    .refine((v) => Math.round(v * 100) === v * 100, "Use at most 2 decimal places"),
});

export const roleRatesSchema = z
  .object({
    role_id: uuid,
    is_salaried: z.boolean(),
    items: z.array(rateItemSchema).max(50, "Up to 50 items per role"),
    /** Monthly salaries for members of a salaried role. */
    salaries: z
      .array(
        z.object({
          user_id: uuid,
          amount: z
            .number({ error: "Enter a salary" })
            .min(0, "Salary can't be negative")
            .max(MAX_RATE, "That salary is too large")
            .refine((v) => Math.round(v * 100) === v * 100, "Use at most 2 decimal places"),
          /** The pay month the amount starts from. */
          from: z.enum(["this", "next"]).default("this"),
        }),
      )
      .max(200)
      .default([]),
  })
  .refine((v) => new Set(v.items.map((i) => i.name.trim().toLowerCase())).size === v.items.length, {
    message: "Each item in a role needs a different name",
    path: ["items"],
  });
export type RoleRatesInput = z.input<typeof roleRatesSchema>;

/** Flatten Zod errors for ActionResult.fieldErrors. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export function firstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Please check the form.";
}

// ---------------------------------------------------------------- notice board (admin)
export const announcementSchema = z.object({
  id: uuid.optional(),
  title: trimmed(2, 120, "Title"),
  body: optionalText(2000, "Message"),
  pinned: z.boolean(),
  expires_on: z.union([isoDate, z.literal("")]),
});
export type AnnouncementInput = z.input<typeof announcementSchema>;

// ---------------------------------------------------------------- payments (main admins)
export const closeMonthSchema = z.object({
  month: monthKey,
  note: optionalText(500, "Note"),
});
export type CloseMonthInput = z.input<typeof closeMonthSchema>;

export const reopenMonthSchema = z.object({ month: monthKey });

export const markPaidSchema = z
  .object({
    ids: z.array(uuid).min(1, "Choose at least one member").max(500),
    paid: z.boolean(),
    paid_on: z.union([isoDate, z.literal("")]),
    reference: optionalText(100, "Reference"),
  })
  .refine((v) => !v.paid || v.paid_on !== "", { message: "Choose the date it was paid", path: ["paid_on"] });
export type MarkPaidInput = z.input<typeof markPaidSchema>;

export const payoutIdsSchema = z.object({ ids: z.array(uuid).min(1, "Choose at least one member").max(500) });

// ---------------------------------------------------------------- two-step login
export const otpCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^[0-9]{6}$/, "Enter the 6-digit code from your authenticator app"),
});
export type OtpCodeInput = z.input<typeof otpCodeSchema>;

export const confirmTwoStepSchema = otpCodeSchema.extend({ factorId: z.string().min(1).max(100) });

// ---------------------------------------------------------------- notifications
export const notificationIdsSchema = z.object({
  ids: z.array(z.number().int().positive()).max(200).optional(),
});

// ---------------------------------------------------------------- batches, exams, centres (admins)
export const batchSchema = z.object({
  id: uuid.optional(),
  name: trimmed(2, 60, "Batch name"),
  is_active: z.boolean(),
});
export type BatchInput = z.input<typeof batchSchema>;

export const examSchema = z.object({
  id: uuid.optional(),
  batch_id: z.uuid("Choose a batch"),
  name: trimmed(2, 80, "Exam name"),
  exam_date: z.union([isoDate, z.literal("")]),
  is_active: z.boolean(),
});
export type ExamInput = z.input<typeof examSchema>;

/** An exam series, e.g. "Ranking Full Papers" (RFP), with the parts each of its exams has. */
export const examSeriesSchema = z.object({
  id: uuid.optional(),
  batch_id: z.uuid("Choose a batch"),
  name: trimmed(2, 80, "Series name"),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9-]{0,11}$/, "Short code: letters and numbers, up to 12 (e.g. RFP)"),
  default_parts: z
    .array(
      z.object({
        name: trimmed(1, 60, "Part name"),
        max_marks: z.coerce.number("Full marks must be a number").gt(0, "Full marks must be more than 0").max(1000),
      }),
    )
    .max(6, "At most 6 parts")
    .refine(
      (parts) => new Set(parts.map((p) => p.name.toLowerCase())).size === parts.length,
      "Two parts have the same name",
    ),
  is_active: z.boolean(),
});
export type ExamSeriesInput = z.input<typeof examSeriesSchema>;

export const centreSchema = z.object({
  id: uuid.optional(),
  name: trimmed(2, 60, "Centre name"),
  is_active: z.boolean(),
});
export type CentreInput = z.input<typeof centreSchema>;

const optionalUuid = z.union([z.uuid(), z.literal("")]);

// ---------------------------------------------------------------- tasks
export const taskSchema = z.object({
  id: uuid.optional(),
  title: trimmed(2, 150, "Title"),
  description: optionalText(2000, "Details"),
  assignee_id: z.uuid("Choose a member"),
  role_id: optionalUuid,
  exam_id: optionalUuid,
  centre_id: optionalUuid,
  quantity: z.number().int().min(1, "At least 1").max(100000, "Too large").nullable(),
  due_date: z.union([isoDate, z.literal("")]),
  priority: z.enum(["normal", "high"]),
  /** Task type, and its field values by field id (checked against the type on the server). */
  type_id: optionalUuid.default(""),
  details: z.record(z.string().max(40), z.string().max(2000)).default({}),
});
export type TaskInput = z.input<typeof taskSchema>;

const taskFieldSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9_]{1,40}$/, "Invalid field"),
    label: trimmed(1, 60, "Field name"),
    kind: z.enum(["text", "long", "link", "date", "number", "select", "file"]),
    required: z.boolean(),
    options: z.array(z.string().trim().min(1).max(80)).max(MAX_TASK_FIELD_OPTIONS).default([]),
  })
  .refine((f) => f.kind !== "select" || f.options.length > 0, { message: "A dropdown needs at least one option" });

export const taskTypeSchema = z.object({
  id: uuid.optional(),
  name: trimmed(2, 60, "Name"),
  icon: z.union([z.enum(TASK_ICON_NAMES), z.literal("")]).default(""),
  color: z.enum(TASK_COLORS).default("blue"),
  description: optionalText(300, "Description"),
  role_id: optionalUuid,
  default_assignee_id: optionalUuid,
  title_template: z.string().trim().max(150).default(""),
  due_days: z.number().int().min(0).max(90).nullable(),
  priority: z.enum(["normal", "high"]),
  active: z.boolean().default(true),
  fields: z
    .array(taskFieldSchema)
    .max(MAX_TASK_FIELDS, `Up to ${MAX_TASK_FIELDS} fields`)
    .refine((fs) => new Set(fs.map((f) => f.id)).size === fs.length, { message: "Two fields have the same id" })
    .refine((fs) => new Set(fs.map((f) => f.label.toLowerCase())).size === fs.length, {
      message: "Two fields have the same name",
    }),
});
export type TaskTypeInput = z.input<typeof taskTypeSchema>;

/** Files uploaded for a task's "File upload" fields: which file goes in which field. */
export const taskFieldFilesSchema = z.object({
  task_id: uuid,
  files: z
    .array(z.object({ field_id: z.string().regex(/^[a-z0-9_]{1,40}$/), file_id: uuid }))
    .min(1)
    .max(20),
});
export type TaskFieldFilesInput = z.input<typeof taskFieldFilesSchema>;

export const taskSendBackSchema = z.object({
  id: uuid,
  note: z.string().trim().min(1, "Say what needs fixing.").max(1000, "Keep it under 1000 characters."),
});

export const taskStatusSchema = z.object({
  id: uuid,
  status: z.enum(["open", "done", "cancelled"]),
});

// ---------------------------------------------------------------- papers
export const PAPER_STAGES = [
  "create_si",
  "typeset_si",
  "convert",
  "typeset_en",
  "review_si",
  "review_en",
  "handover",
  "scheme",
  "scheme_rewrite",
  "scheme_en",
  "mark",
] as const;

const optionalDate = z.union([isoDate, z.literal("")]);
const optionalLink = z.union([
  z.literal(""),
  z.url({ protocol: /^https?$/, error: "Paste a full link starting with https://" }).max(500, "That link is too long"),
]);

export const paperSchema = z
  .object({
    title: trimmed(2, 140, "Title"),
    kind: z.enum(["paper", "tute"]),
    medium: z.enum(["si", "both"]),
    /** "split" = a full paper over two weeks: MCQ this week, SE & Essay the next. */
    part: z.enum(["mcq", "essay", "full", "split"]),
    exam_id: optionalUuid,
    /** Exam for the SE & Essay part when split. */
    exam2_id: optionalUuid,
    exam_day: optionalDate,
    notes: optionalText(1000, "Notes"),
    stages: z
      .array(
        z.object({
          stage: z.enum(PAPER_STAGES),
          owner_id: optionalUuid,
          start_date: optionalDate,
          due_date: optionalDate,
          /** Pre-exam stage times from the work window ("…+05:30"), or "". */
          start_at: z.string().max(40).optional().default(""),
          due_at: z.string().max(40).optional().default(""),
          skip: z.boolean(),
        }),
      )
      .length(PAPER_STAGES.length),
  })
  .refine((v) => v.stages.every((s) => s.skip || !s.start_date || !s.due_date || s.start_date <= s.due_date), {
    message: "A stage starts after its due date. Check the dates.",
    path: ["stages"],
  });
export type PaperInput = z.input<typeof paperSchema>;

export const paperStageUpdateSchema = z
  .object({
    stage_id: uuid,
    owner_id: optionalUuid,
    start_date: optionalDate,
    due_date: optionalDate,
    action: z.enum(["save", "skip", "done"]),
    /** Pre-exam stages: the times picked on the calendar (optional). */
    stage: z.enum(PAPER_STAGES).optional(),
    start_at: z.string().max(40).optional(),
    due_at: z.string().max(40).optional(),
  })
  .refine((v) => !v.start_date || !v.due_date || v.start_date <= v.due_date, {
    message: "The start date is after the due date.",
    path: ["start_date"],
  });

/** Stages that take files (every stage except marking the scripts). */
export const UPLOAD_STAGES = [
  "create_si",
  "typeset_si",
  "convert",
  "typeset_en",
  "review_si",
  "review_en",
  "handover",
  "scheme",
  "scheme_rewrite",
  "scheme_en",
] as const;

export const MAX_PAPER_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

/** A paper made and marked before the system: added as finished, for marking. */
export const pastPaperSchema = z.object({
  title: z.string().trim().min(2, "Give the paper a name").max(130, "Keep the name under 130 letters"),
  parts: z.enum(["split", "mcq", "essay", "full"]),
  medium: z.enum(["si", "both"]),
  exam_day: z.union([z.literal(""), z.iso.date("Choose a valid date")]),
});
export type PastPaperInput = z.input<typeof pastPaperSchema>;

export const paperFileSchema = z.object({
  paper_id: uuid,
  stage: z.enum(UPLOAD_STAGES, "This stage doesn't take files"),
  storage_path: z.string().min(3).max(400),
  file_name: z.string().trim().min(1).max(200),
  mime_type: z.string().max(150).nullable(),
  size_bytes: z.number().int().min(1).max(MAX_PAPER_FILE_BYTES, "Each file must be 25 MB or smaller"),
  tag: z.enum(
    ["paper", "corrected", "images", "answers", "marked", "source", "final", "other"],
    "Choose what this file is",
  ),
  note: optionalText(300, "Remark"),
});
export type PaperFileInput = z.input<typeof paperFileSchema>;

export const paperFileEditSchema = z.object({
  id: uuid,
  paper_id: uuid,
  file_name: z.string().trim().min(1, "Give the file a name").max(200, "Keep the name under 200 letters"),
  tag: paperFileSchema.shape.tag,
  note: optionalText(300, "Remark"),
});
export type PaperFileEditInput = z.input<typeof paperFileEditSchema>;

export const TASKS_BUCKET = "tasks";
export const MAX_TASK_FILE_BYTES = 50 * 1024 * 1024; // 50 MB, same as the "tasks" bucket
export const MAX_TASK_FILES_AT_ONCE = 20;
export const taskFilesSchema = z.object({
  task_id: uuid,
  kind: z.enum(["brief", "work"]),
  files: z
    .array(
      z.object({
        storage_path: z.string().min(3).max(400),
        file_name: z.string().trim().min(1).max(200),
        mime_type: z.string().max(150).nullable(),
        size_bytes: z.number().int().min(1).max(MAX_TASK_FILE_BYTES, "Each file must be 50 MB or smaller"),
      }),
    )
    .min(1, "Choose a file")
    .max(MAX_TASK_FILES_AT_ONCE, `Up to ${MAX_TASK_FILES_AT_ONCE} files at a time`),
});
export type TaskFilesInput = z.input<typeof taskFilesSchema>;

export const paperDefaultOwnersSchema = z.object({
  owners: z.record(z.enum(PAPER_STAGES), optionalUuid),
});

export const stageLinkSchema = z.object({ stage_id: uuid, link: optionalLink });

// ---------------------------------------------------------------- phone notifications
export const pushSubscriptionSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(1000),
  p256dh: z.string().min(20).max(200),
  auth: z.string().min(8).max(100),
  device: z.string().trim().max(120),
});

// ---------------------------------------------------------------- paper notes, group links, marking log
export const paperNoteSchema = z.object({
  paper_id: uuid,
  stage: z.union([z.enum(PAPER_STAGES), z.literal("")]),
  body: trimmed(1, 3000, "Note"),
});

// ---------------------------------------------------------------- replies, blockers, prerequisites, repeats
export const replySchema = z.object({
  kind: z.enum(["task", "paper"]),
  id: uuid,
  parent_id: uuid.nullable(),
  body: trimmed(1, 2000, "Reply"),
  mentions: z.array(uuid).max(10),
  file_ids: z.array(uuid).max(5),
});
export type ReplyInput = z.infer<typeof replySchema>;

export const ISSUE_CATEGORIES = [
  "missing_info",
  "waiting_on_someone",
  "file_problem",
  "tools",
  "accuracy",
  "format",
  "missing_part",
  "language",
  "other",
] as const;

export const raiseIssueSchema = z.object({
  target: z.enum(["task", "stage", "submission"]),
  id: uuid,
  kind: z.enum(["blocker", "correction"]),
  category: z.enum(ISSUE_CATEGORIES),
  note: optionalText(1000, "Note"),
});
export type RaiseIssueInput = z.infer<typeof raiseIssueSchema>;

export const issueTransitionSchema = z
  .object({
    id: uuid,
    version: z.number().int().min(1),
    next: z.enum(["acknowledged", "resolved", "open"]),
    note: optionalText(1000, "Note"),
  })
  .refine((v) => v.next !== "resolved" || v.note.length > 0, { message: "Say how it was resolved", path: ["note"] });

export const prerequisitesSchema = z.object({ task_id: uuid, requires: z.array(uuid).max(10) });

export const seriesSchema = z
  .object({
    id: uuid.optional(),
    title: trimmed(2, 200, "Task"),
    description: optionalText(2000, "Details"),
    assignee_id: uuid,
    role_id: z.union([uuid, z.literal("")]),
    type_id: z.union([uuid, z.literal("")]),
    details: z.record(z.string(), z.string().max(2000)),
    priority: z.enum(["normal", "high"]),
    quantity: z.number().int().min(1).max(100000).nullable(),
    frequency: z.enum(["weekly", "monthly"]),
    weekdays: z.array(z.number().int().min(1).max(7)).max(7),
    month_day: z.number().int().min(1).max(31).nullable(),
    starts_on: isoDate,
    ends_on: z.union([isoDate, z.literal("")]),
  })
  .refine((v) => (v.frequency === "weekly" ? v.weekdays.length > 0 : v.month_day !== null), {
    message: "Pick the days it repeats on",
    path: ["weekdays"],
  })
  .refine((v) => !v.ends_on || v.ends_on >= v.starts_on, {
    message: "The end date is before the start",
    path: ["ends_on"],
  });
export type SeriesInput = z.infer<typeof seriesSchema>;

export const groupLinksSchema = z.object({
  lms_group_link: z.union([
    z.literal(""),
    z.url({ protocol: /^https$/, error: "Paste a full link starting with https://" }).max(500),
  ]),
  physical_group_link: z.union([
    z.literal(""),
    z.url({ protocol: /^https$/, error: "Paste a full link starting with https://" }).max(500),
  ]),
});

export const markingLogSchema = z.object({
  paper_ids: z.array(uuid).min(1, "Choose the paper you marked.").max(4),
  rows: z
    .array(
      z.object({
        centre_id: uuid,
        mcq: z.number().int().min(0).max(5000),
        essay: z.number().int().min(0).max(5000),
        full: z.number().int().min(0).max(5000).default(0),
      }),
    )
    .min(1)
    .max(50),
});

// ---------------------------------------------------------------- concession students (admins)
export const CONCESSION_BUCKET = "concession";
export const MAX_CONCESSION_FILE_BYTES = 10 * 1024 * 1024; // 10 MB, same as the "concession" bucket
export const MAX_CONCESSION_FILES_AT_ONCE = 5;
export const CONCESSION_FILE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/pdf",
];

/** "077 123 4567", "+94771234567" → "0771234567". */
export function slPhone(value: string): string {
  const digits = value.replace(/[\s-]/g, "");
  return digits.replace(/^\+?94(?=\d{9}$)/, "0");
}

export const concessionStudentSchema = z.object({
  id: uuid.optional(),
  expected_updated_at: z.string().max(40).optional(),
  student_no: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[0-9A-Z][0-9A-Z/-]{0,29}$/, "Student ID: letters, numbers, - or /, up to 30"),
  full_name: trimmed(2, 120, "Name"),
  batch_id: z.uuid("Choose a batch"),
  centre_id: optionalUuid,
  card_type: z.enum(["free", "half", "paid"], "Choose the card type"),
  gn_division: optionalText(100, "GN division"),
  certificate_issued_on: optionalDate,
  reason: optionalText(1000, "Reason"),
  monthly_amount: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || (/^\d{1,7}(\.\d{1,2})?$/.test(v) && Number(v) <= 1_000_000),
      "Enter an amount in rupees",
    ),
  consent_on: optionalDate,
});
export type ConcessionStudentInput = z.input<typeof concessionStudentSchema>;

export const concessionCardSchema = z.object({
  id: uuid,
  expected_updated_at: z.string().max(40).optional(),
  card_type: z.enum(["free", "half", "paid"]),
  status: z.enum(["applied", "verified", "under_review", "ended"]),
  note: optionalText(500, "Reason"),
});
export type ConcessionCardInput = z.input<typeof concessionCardSchema>;

export const concessionGuardianSchema = z.object({
  id: uuid.optional(),
  student_id: uuid,
  relationship: z.enum(["mother", "father", "guardian"], "Choose who this is"),
  full_name: trimmed(2, 120, "Name"),
  occupation: trimmed(2, 100, "Occupation"),
  phone: z
    .string()
    .transform(slPhone)
    .refine((v) => v === "" || /^0\d{9}$/.test(v), "Enter a 10-digit phone number, e.g. 0771234567"),
});
export type ConcessionGuardianInput = z.input<typeof concessionGuardianSchema>;

export const concessionFilesSchema = z.object({
  student_id: uuid,
  files: z
    .array(
      z.object({
        storage_path: z.string().min(3).max(400),
        file_name: z.string().trim().min(1).max(200),
        mime_type: z.string().max(150).nullable(),
        size_bytes: z.number().int().min(1).max(MAX_CONCESSION_FILE_BYTES, "Each file must be 10 MB or smaller"),
      }),
    )
    .min(1, "Choose a file")
    .max(MAX_CONCESSION_FILES_AT_ONCE, `Up to ${MAX_CONCESSION_FILES_AT_ONCE} files at a time`),
});
export type ConcessionFilesInput = z.input<typeof concessionFilesSchema>;

// ---------------------------------------------------------------- student results (results page)
export const examPartSchema = z.object({
  id: uuid.optional(),
  exam_id: uuid,
  name: trimmed(1, 60, "Part name"),
  max_marks: z.coerce
    .number<string | number>("Enter the full marks")
    .positive("Full marks must be more than 0")
    .max(1000),
  sort_order: z.number().int().min(0).max(100).optional(),
});
export type ExamPartInput = z.input<typeof examPartSchema>;

const markValue = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{1,4}(\.\d{1,2})?$/.test(v), "Marks must be a number");

export const resultsSaveSchema = z.object({
  exam_id: uuid,
  rows: z
    .array(
      z.object({
        student_id: uuid,
        attendance: z.enum(["present", "absent", "excused"]).nullable(),
        note: optionalText(300, "Note"),
        marks: z.record(uuid, markValue),
      }),
    )
    .min(1, "Nothing to save")
    .max(1000),
});
export type ResultsSaveInput = z.input<typeof resultsSaveSchema>;

// ---------------------------------------------------------------- concession payments and flags (admins)
export const concessionPaymentSchema = z
  .object({
    student_id: uuid,
    month: monthKey,
    status: z.enum(["paid", "unpaid"]).nullable(),
    amount: z
      .string()
      .trim()
      .refine(
        (v) => v === "" || (/^\d{1,7}(\.\d{1,2})?$/.test(v) && Number(v) <= 1_000_000),
        "Enter an amount in rupees",
      ),
    paid_on: z.union([isoDate, z.literal("")]),
    note: optionalText(300, "Note"),
  })
  .refine((v) => v.status !== "paid" || v.amount !== "", { message: "Enter the amount paid", path: ["amount"] });
export type ConcessionPaymentInput = z.input<typeof concessionPaymentSchema>;

export const concessionFlagSchema = z.object({
  student_id: uuid,
  kind: z.enum(["needs_review", "warning", "top"], "Choose the kind of flag"),
  reason: trimmed(3, 500, "Reason"),
});
export type ConcessionFlagInput = z.input<typeof concessionFlagSchema>;

export const concessionFlagResolveSchema = z.object({ id: uuid, student_id: uuid, note: optionalText(300, "Note") });
export type ConcessionFlagResolveInput = z.input<typeof concessionFlagResolveSchema>;

// ---------------------------------------------------------------- concession CSV import (admins)
const importFileName = z.string().trim().max(200);

export const studentsImportSchema = z.object({
  file_name: importFileName,
  rows: z
    .array(
      concessionStudentSchema.omit({ id: true, expected_updated_at: true }).extend({
        guardians: z.array(concessionGuardianSchema.omit({ id: true, student_id: true })).max(2),
      }),
    )
    .min(1, "Nothing to import")
    .max(1000, "Import at most 1,000 students at a time"),
});
export type StudentsImportInput = z.input<typeof studentsImportSchema>;

export const paymentsImportSchema = z.object({
  file_name: importFileName,
  rows: z
    .array(
      z
        .object({
          student_id: uuid,
          month: monthKey,
          status: z.enum(["paid", "unpaid"]),
          amount: z
            .string()
            .trim()
            .refine((v) => v === "" || /^\d{1,7}(\.\d{1,2})?$/.test(v), "Enter an amount in rupees"),
          paid_on: z.union([isoDate, z.literal("")]),
          note: optionalText(300, "Note"),
        })
        .refine((v) => v.status !== "paid" || v.amount !== "", "Enter the amount paid"),
    )
    .min(1, "Nothing to import")
    .max(1000, "Import at most 1,000 payments at a time"),
});
export type PaymentsImportInput = z.input<typeof paymentsImportSchema>;

// ---------------------------------------------------------------- fee reminders (monthly paid lists + WhatsApp)
export const CLASS_MODES = ["physical", "online", "both"] as const;
export type ClassMode = (typeof CLASS_MODES)[number];

export const feeClassSchema = z.object({
  id: uuid.optional(),
  batch_id: z.uuid("Choose a batch"),
  name: trimmed(2, 120, "Class name"),
  is_active: z.boolean().default(true),
  mode: z.enum(CLASS_MODES, "Choose Physical, Online or Both").default("both"),
});
export type FeeClassInput = z.input<typeof feeClassSchema>;

const feeImportStudentRowSchema = z.object({
  student_key: trimmed(2, 200, "Student key"),
  full_name: trimmed(1, 150, "Student name"),
  email_norm: optionalText(200, "Email"),
  raw_email: optionalText(200, "Email"),
  whatsapp_norm: z
    .string()
    .regex(/^[0-9]{9,15}$/)
    .nullable(),
  raw_whatsapp: optionalText(60, "WhatsApp"),
  mobile_norm: z
    .string()
    .regex(/^[0-9]{9,15}$/)
    .nullable(),
  raw_mobile: optionalText(60, "Mobile"),
  institute: optionalText(100, "Institute"),
  district: optionalText(100, "District"),
  is_new_student: z.boolean(),
  amount: z.number().min(0).max(10_000_000).nullable(),
  export_label: optionalText(120, "Label"),
  raw_classes: optionalText(500, "Classes"),
});

export const feeMonthImportSchema = z.object({
  batch_id: z.uuid("Choose a batch"),
  month: monthKey,
  file_name: importFileName,
  groups: z
    .array(
      z
        .object({
          /** Existing class ID, or empty string when creating a new class by name. */
          class_id: optionalUuid.default(""),
          /** New class name when class_id is "". */
          new_class_name: optionalText(120, "Class name").default(""),
          raw_row_count: z.number().int().min(0).max(10_000),
          duplicates_merged: z.number().int().min(0).max(10_000),
          rows: z.array(feeImportStudentRowSchema).min(1, "Each selected class must have at least 1 student").max(5000),
        })
        .refine((g) => g.class_id !== "" || g.new_class_name.trim().length >= 2, {
          message: "Choose an existing class or enter a new class name (at least 2 characters).",
        }),
    )
    .min(1, "Select at least one class to import")
    .max(30, "Import at most 30 classes from one file"),
});
export type FeeMonthImportInput = z.input<typeof feeMonthImportSchema>;

export const feeMonthDeleteSchema = z.object({
  class_id: uuid,
  month: monthKey,
});

export const feeFollowupSchema = z.object({
  class_id: uuid,
  due_month: monthKey,
  student_key: trimmed(2, 200, "Student key"),
  student_name: optionalText(150, "Student name"),
  email_norm: optionalText(200, "Email"),
  whatsapp_norm: z
    .string()
    .regex(/^[0-9]{9,15}$/)
    .nullable(),
  // The dialog only picks the first four; the Renewals outcomes are kept when a row is saved again.
  status: z.enum(["pending", "messaged", "excused", "dropped", "promised", "cant_afford", "moved_class"]),
  label: optionalText(80, "Label").nullable().optional(),
  note: optionalText(500, "Note").nullable().optional(),
  template_id: optionalUuid.nullable().optional(),
  increment_message: z.boolean().optional(),
});
export type FeeFollowupInput = z.input<typeof feeFollowupSchema>;

/** An outcome for an unpaid student on the Renewals page. */
export const followupOutcomeSchema = z.object({
  class_id: uuid,
  due_month: monthKey,
  student_key: z.string().min(2).max(200),
  student_name: z.string().max(150),
  whatsapp_norm: z
    .string()
    .regex(/^[0-9]{9,15}$/)
    .nullable(),
  outcome: z.enum(["no_answer", "promised", "cant_afford", "moved_class", "dropped", "excused"]),
  promised_by: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date")
    .nullable()
    .optional(),
  reason: z.enum(["exams", "money", "moved_away", "timing", "other_institute", "other"]).nullable().optional(),
  moved_to: uuid.nullable().optional(),
  note: z.string().max(500).optional(),
  called: z.boolean().default(true),
});
export type FollowupOutcomeInput = z.input<typeof followupOutcomeSchema>;

export const callOwnerSchema = z.object({ class_id: uuid, owner_id: uuid.nullable() });
export type CallOwnerInput = z.input<typeof callOwnerSchema>;

export const renewalSettingsSchema = z.object({
  due_day: z.coerce.number().int().min(1, "Pick a day from 1 to 28").max(28, "Pick a day from 1 to 28"),
  target_pct: z.coerce.number().int().min(1, "Pick a share from 1 to 100%").max(100, "Pick a share from 1 to 100%"),
});
export type RenewalSettingsInput = z.input<typeof renewalSettingsSchema>;

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
/** Days away (My week). user_id is for admins adding someone else's days off. */
export const dayOffSchema = z
  .object({
    from: isoDay,
    to: isoDay,
    note: z.string().trim().max(200, "Keep the note under 200 characters").default(""),
    user_id: uuid.nullable().optional(),
  })
  .refine((d) => d.to >= d.from, { message: "The last day can't be before the first", path: ["to"] });
export type DayOffInput = z.input<typeof dayOffSchema>;

export const feeTemplateSchema = z.object({
  id: uuid.optional(),
  name: trimmed(2, 80, "Template name"),
  body: trimmed(5, 3000, "Message body"),
  is_default: z.boolean().default(false),
});
export type FeeTemplateInput = z.input<typeof feeTemplateSchema>;

// ---------------------------------------------------------------- monthly & future-month class tutes

// ---------------------------------------------------------------------------
// Tute stock (Phase 1)
// ---------------------------------------------------------------------------
const copies = (label: string, min = 1) =>
  z.coerce
    .number(`${label} must be a number`)
    .int(`${label} must be a whole number`)
    .min(min, `${label} must be at least ${min}`)
    .max(100000, `${label} is too large`);

export const tuteCountSchema = z.object({
  tute_id: uuid,
  counted: copies("Count", 0),
  note: optionalText(300, "Note").default(""),
});
export type TuteCountInput = z.input<typeof tuteCountSchema>;

export const tuteDamagedSchema = z.object({
  tute_id: uuid,
  qty: copies("Copies"),
  month: monthKey,
  note: optionalText(300, "Note").default(""),
});
export type TuteDamagedInput = z.input<typeof tuteDamagedSchema>;

/** Count all: one shelf count per tute (blank rows are left out by the page). */
export const tuteCountManySchema = z
  .array(z.object({ tute_id: uuid, counted: copies("Count", 0) }))
  .min(1, "Enter at least one count")
  .max(300);
export type TuteCountManyInput = z.input<typeof tuteCountManySchema>;

const classMonth = { class_id: uuid, month: monthKey };
/** Ticking names in a class folder. */
export const tuteGiveSchema = z.object({
  ...classMonth,
  students: z.array(uuid).min(1, "Choose a student").max(5000),
  request_id: uuid,
});
export type TuteGiveInput = z.input<typeof tuteGiveSchema>;

/** A class without a list: count the room. */
export const tuteGiveHeadsSchema = z.object({
  ...classMonth,
  tute_ids: z.array(uuid).min(1, "Put a tute in this class first").max(50),
  heads: z.number().int().min(1, "Count at least 1 student").max(5000, "That is too many students"),
  request_id: uuid,
});
export type TuteGiveHeadsInput = z.input<typeof tuteGiveHeadsSchema>;

export const tuteClassTuteSchema = z.object({ ...classMonth, tute_id: uuid });
export type TuteClassTuteInput = z.input<typeof tuteClassTuteSchema>;
export const tuteLaterSchema = tuteClassTuteSchema.extend({ later: z.boolean() });
export type TuteLaterInput = z.input<typeof tuteLaterSchema>;

/** One student's tutes, or everything one tap gave. */
export const tuteTakeBackSchema = z.object({ ...classMonth, student: uuid.optional(), request_id: uuid.optional() });
export type TuteTakeBackInput = z.input<typeof tuteTakeBackSchema>;

export const tuteFindSchema = z.object({ month: monthKey, text: z.string().trim().min(2).max(60) });

/** Copies that came without an order in the app. */
export const tuteArrivedSchema = z.object({
  tute_id: uuid,
  qty: copies("Copies"),
  cost: z.coerce.number().min(0, "Cost can't be negative").max(100000000).nullable().default(null),
});
export type TuteArrivedInput = z.input<typeof tuteArrivedSchema>;

export const tuteSaveSchema = z.object({
  id: uuid.optional(),
  name: trimmed(2, 150, "Tute name"),
  code: optionalText(30, "Tute code").default(""),
  is_active: z.boolean().default(true),
  pages: z.coerce.number().int().min(1, "Pages must be at least 1").max(2000).nullable(),
  reorder_level: z.coerce.number().int().min(0).max(100000).nullable(),
  print_batch: z.coerce.number().int().min(1, "Print in batches of at least 1").max(10000),
  paper_id: uuid.nullable().default(null),
  opening_stock: z.coerce.number().int().min(0, "Opening copies can't be negative").max(100000).nullable().optional(),
  schedule_class_ids: z.array(uuid).max(50).optional(),
  schedule_month: monthKey.optional(),
});
export type TuteSaveInput = z.input<typeof tuteSaveSchema>;

export const tutePrinterSchema = z.object({
  id: uuid.optional(),
  name: trimmed(2, 100, "Printer name"),
  phone: phone("phone number").default(""),
  notes: optionalText(300, "Notes").default(""),
  usual_days: z.coerce.number().int().min(1, "At least 1 day").max(90, "At most 90 days"),
  is_active: z.boolean().default(true),
});
export type TutePrinterInput = z.input<typeof tutePrinterSchema>;

/** One order paper: several tutes to one printer. */
export const tuteOrderSchema = z.object({
  items: z.array(z.object({ tute_id: uuid, qty: copies("Copies") })).min(1, "Tick a tute to order").max(100),
  printer_id: uuid.nullable().default(null),
  due_date: isoDate.nullable().default(null),
  note: optionalText(300, "Note").default(""),
});
export type TuteOrderInput = z.input<typeof tuteOrderSchema>;

export const tutePrintJobUpdateSchema = z.object({
  id: uuid,
  qty: copies("Copies"),
  printer_id: uuid.nullable().default(null),
  due_date: isoDate.nullable().default(null),
  cost: z.coerce.number().min(0, "Cost can't be negative").max(100000000).nullable().default(null),
  note: optionalText(300, "Note").default(""),
});
export type TutePrintJobUpdateInput = z.input<typeof tutePrintJobUpdateSchema>;

export const tuteReceiveSchema = z.object({
  id: uuid,
  qty: copies("Copies"),
  cost: z.coerce.number().min(0, "Cost can't be negative").max(100000000).nullable().optional(),
});
export type TuteReceiveInput = z.input<typeof tuteReceiveSchema>;

export const tuteJobStatusSchema = z.object({ id: uuid, status: z.enum(["printing", "cancelled"]) });
export type TuteJobStatusInput = z.input<typeof tuteJobStatusSchema>;

export const MAX_TUTE_COVER_BYTES = 5 * 1024 * 1024;
export const tuteCoverSchema = z.object({
  tute_id: uuid,
  path: z.string().trim().min(1).max(300).nullable(),
});
export type TuteCoverInput = z.input<typeof tuteCoverSchema>;

const BAY_RANGE = "Bay is a number from 1 to 999.";
export const tutePlaceSchema = z
  .object({
    tute_id: uuid,
    rack_shelf: z
      .string()
      .trim()
      .max(20, "Keep the shelf name to 20 characters.")
      .nullable()
      .transform((v) => v || null),
    rack_slot: z.number().int().min(1, BAY_RANGE).max(999, BAY_RANGE).nullable(),
  })
  .refine((v) => v.rack_shelf !== null || v.rack_slot === null, {
    message: "Name the shelf before its bay.",
    path: ["rack_slot"],
  });
export type TutePlaceInput = z.input<typeof tutePlaceSchema>;

// ---------------------------------------------------------------------------
// Speed Post (Phase 3)
// ---------------------------------------------------------------------------
export const postCardSchema = z.object({
  id: uuid.nullable().default(null),
  batch_id: uuid,
  class_id: uuid.nullable().default(null),
  name: trimmed(1, 120, "Card name"),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^([A-Z0-9][A-Z0-9.]{0,19})?$/, "Use up to 20 letters, digits or dots for the code"),
  ref_pattern: optionalText(60, "Reference pattern").default(""),
});
export type PostCardInput = z.input<typeof postCardSchema>;

const localPhone = z.string().regex(/^0[0-9]{9}$/, "Use 10 digits starting with 0").nullable();

/** One row read by lib/post/roster.ts, as staged for a card. */
const postStageRowSchema = z.object({
  source_row: z.number().int().min(0).max(1_000_000),
  stable_key: optionalText(100, "Student ID").nullable(),
  name: trimmed(1, 150, "Name"),
  address: optionalText(500, "Address"),
  city: optionalText(100, "Nearest city"),
  mobile1: optionalText(40, "Mobile 1"),
  mobile2: optionalText(40, "Mobile 2"),
  description: optionalText(100, "Description"),
  display_name: trimmed(1, 150, "Label name"),
  phone1: localPhone,
  phone2: localPhone,
  card_code: optionalText(20, "Card code").nullable(),
  content_month: monthKey.nullable(),
  sets: z.number().int().min(1).max(10),
  new_student: z.boolean(),
  issues: z.array(z.string().max(30)).max(20),
});

export const postStageSchema = z.object({
  draft_id: uuid,
  card_id: uuid,
  file_name: importFileName,
  rows: z.array(postStageRowSchema).min(1, "The list has no rows").max(5000, "At most 5,000 rows"),
});
export type PostStageInput = z.input<typeof postStageSchema>;

export const postApplySchema = z.object({ draft_id: uuid, upload_id: uuid, revision: z.number().int().min(0) });
export type PostApplyInput = z.input<typeof postApplySchema>;

/** A reviewer's edits to one draft row; only the keys sent are changed. */
export const postDraftRowSchema = z.object({
  id: uuid,
  values: z
    .object({
      display_name: trimmed(1, 150, "Label name"),
      address: optionalText(500, "Address"),
      city: optionalText(100, "Nearest city"),
      phone1: localPhone,
      phone2: localPhone,
      content_month: monthKey.nullable(),
      sets: z.number().int().min(1).max(10),
      new_student: z.boolean(),
      hold_reason: optionalText(200, "Hold reason"),
      address_ok: z.boolean(),
    })
    .partial(),
});
export type PostDraftRowInput = z.input<typeof postDraftRowSchema>;

const postTuteQty = z.object({ tute_id: uuid, qty: z.number().int().min(1).max(10) });

/** A card's standard set for a content month (base) or its new-student extras (month null). */
export const postSetSchema = z
  .object({
    draft_id: uuid,
    card_id: uuid,
    kind: z.enum(["base", "extra"]),
    month: monthKey.nullable(),
    items: z.array(postTuteQty).max(50),
  })
  .refine((v) => (v.kind === "base") === (v.month !== null), "A standard set needs its month");
export type PostSetInput = z.input<typeof postSetSchema>;

const postChoiceItems = z
  .array(
    z.discriminatedUnion("action", [
      z.object({ action: z.literal("exclude"), tute_id: uuid, month: monthKey.optional() }),
      z.object({ action: z.enum(["only", "add", "final"]), tute_id: uuid, month: monthKey.optional(), qty: z.number().int().min(1).max(10) }),
    ]),
  )
  .max(50);

/** One row's own contents. Empty resets it to the class set. */
export const postChoicesSchema = z.object({ row_id: uuid, items: postChoiceItems });
export type PostChoicesInput = z.input<typeof postChoicesSchema>;

const postSpecial = z.object({
  /** The words of the list. Null makes the student ordinary again. */
  special: z.string().max(300).nullable(),
  ok: z.boolean(),
  content_month: monthKey.nullable().optional(),
  sets: z.number().int().min(1).max(10),
  choices: postChoiceItems,
});
/** Special students: rows already on the sheet, or lines of the special list. */
export const postSpecialsSchema = z.object({
  draft_id: uuid,
  rows: z
    .array(
      z.union([
        postSpecial.extend({ row_id: uuid }),
        postSpecial.extend(postStageRowSchema.omit({ card_code: true, content_month: true, sets: true }).shape).extend({ card_id: uuid }),
      ]),
    )
    .min(1, "Choose at least one student")
    .max(1000, "At most 1,000 special students at a time"),
});
export type PostSpecialsInput = z.input<typeof postSpecialsSchema>;

/** A parcel for someone with no uploaded row: their label details and the books they get. */
export const postOneOffSchema = z.object({
  draft_id: uuid,
  card_id: uuid,
  values: z.object({
    display_name: trimmed(1, 150, "Label name"),
    address: trimmed(1, 500, "Address"),
    city: optionalText(100, "Nearest city"),
    phone1: localPhone,
    phone2: localPhone,
  }),
  items: z.array(postTuteQty).min(1, "Choose at least one tute").max(50),
});
export type PostOneOffInput = z.input<typeof postOneOffSchema>;

/** Release a checked draft. request_id makes a retry open the same round. */
export const postReleaseSchema = z.object({
  draft_id: uuid,
  revision: z.number().int().min(0),
  fingerprint: z.string().regex(/^[0-9a-f]{32}$/),
  request_id: uuid,
  confirm: z.boolean().default(false),
});
export type PostReleaseInput = z.input<typeof postReleaseSchema>;

/** Rows of one draft picked for a bulk decision (extras, same learner, household). */
export const postRowsPickSchema = z.object({
  draft_id: uuid,
  row_ids: z.array(uuid).min(1).max(5000),
  yes: z.boolean(),
});
export type PostRowsPickInput = z.input<typeof postRowsPickSchema>;

/** What the post office prints: 13 characters, or the 6 digit reference on the receipt. */
export const TRACKING_NUMBER = /^([A-Z]{2}\d{9}[A-Z]{2}|\d{6})$/;
export const postTrackingSchema = z.object({ id: uuid, tracking: optionalText(60, "Tracking number") });
export type PostTrackingInput = z.input<typeof postTrackingSchema>;

export const postHandoverSchema = z.object({
  id: uuid,
  receipt_total: z.coerce.number().min(0, "Can't be negative").max(100000000).nullable().default(null),
});
export type PostHandoverInput = z.input<typeof postHandoverSchema>;

export const postParcelStatusSchema = z.object({
  id: uuid,
  status: z.enum(["delivered", "returned", "lost"]),
  copies_ok: z.boolean().default(true),
});
export type PostParcelStatusInput = z.input<typeof postParcelStatusSchema>;

// ---------------------------------------------------------------------------
// Classes page
// ---------------------------------------------------------------------------
/** Today's "paid so far" for a class (this month). */
export const classPaidCountSchema = z.object({ class_id: uuid, count: copies("Paid students", 0) });
export type ClassPaidCountInput = z.input<typeof classPaidCountSchema>;

/** A class's monthly fee from a month onwards (Money page, main admins). */
export const classFeeSchema = z.object({
  class_id: uuid,
  from_month: monthKey,
  // "2,500" is fine; a blank box must never become Rs 0.
  fee: z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/[,\s]/g, "") || undefined : v),
    z.coerce
      .number({ message: "Enter the fee" })
      .min(0, "The fee can't be below 0")
      .max(10_000_000, "The fee is too large"),
  ),
});
export type ClassFeeInput = z.input<typeof classFeeSchema>;

/** Schedule several tutes for several classes in one month. */
export const classTutesAssignSchema = z.object({
  month: monthKey,
  class_ids: z.array(uuid).min(1, "Pick at least one class").max(100),
  tute_ids: z.array(uuid).min(1, "Pick at least one tute").max(100),
});
export type ClassTutesAssignInput = z.input<typeof classTutesAssignSchema>;

export const classTutesCopySchema = z
  .object({
    class_id: uuid,
    from_month: monthKey,
    to_month: monthKey,
  })
  .refine((v) => v.from_month !== v.to_month, { message: "Choose two different months" });
export type ClassTutesCopyInput = z.input<typeof classTutesCopySchema>;

// ---------------------------------------------------------------------------
// A/L Results collection & verification
// ---------------------------------------------------------------------------
const alGradeEnum = z.enum(["", "A", "B", "C", "S", "F", "AB", "W", "X"]);

export const alSubjectGradeSchema = z.object({
  name: z.string().trim().max(100),
  grade: alGradeEnum,
});

export const alCampaignCreateSchema = z.object({
  exam_year: z.coerce.number().int().min(2020, "Enter a valid exam year").max(2040, "Enter a valid exam year"),
  title: trimmed(2, 120, "Campaign title"),
});
export type AlCampaignCreateInput = z.input<typeof alCampaignCreateSchema>;

export const alCampaignSettingsSchema = z.object({
  campaign_id: uuid,
  public_form_open: z.boolean(),
});
export type AlCampaignSettingsInput = z.input<typeof alCampaignSettingsSchema>;

export const alImportRowSchema = z.object({
  student_key: z.string().trim().min(2).max(220),
  full_name: z.string().trim().min(1).max(180),
  email: z.string().trim().max(200).default(""),
  alternate_emails: z.array(z.string().trim().max(200)).max(10).default([]),
  nic: z.string().trim().max(40).default(""),
  nic_status: z.enum(["valid", "parent_nic", "invalid", "missing"]).default("missing"),
  alternate_nics: z.array(z.string().trim().max(40)).max(10).default([]),
  mobile: z.string().trim().max(40).default(""),
  mobile_norm: z
    .string()
    .regex(/^[0-9]{9,15}$/)
    .nullable()
    .default(null),
  whatsapp: z.string().trim().max(40).default(""),
  whatsapp_norm: z
    .string()
    .regex(/^[0-9]{9,15}$/)
    .nullable()
    .default(null),
  date_of_birth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  gender: z.string().trim().max(30).default(""),
  district: z.string().trim().max(80).default(""),
  school: z.string().trim().max(200).default(""),
  institute: z.string().trim().max(100).default(""),
  address: z.string().trim().max(500).default(""),
  lms_student_index: z.string().trim().max(40).default(""),
  joined_date: z.string().trim().max(40).default(""),
  shy_bucket: z.enum(["1st", "2nd", "3rd", "older", "early", "unknown"]).default("unknown"),
  birth_year: z.number().int().min(1940).max(2020).nullable().default(null),
  enrollments: z.number().int().min(0).max(10000).default(0),
  live_sessions: z.number().int().min(0).max(100000).default(0),
  recordings_watched: z.number().int().min(0).max(100000).default(0),
  study_hours: z.number().int().min(0).max(100000).default(0),
  papers_written: z.number().int().min(0).max(10000).default(0),
  merged_count: z.number().int().min(1).max(1000).default(1),
  source_exam_year: z.string().trim().max(40).default(""),
});

export const alImportBatchSchema = z.object({
  campaign_id: uuid,
  file_name: z.string().trim().max(200).default(""),
  raw_row_count: z.number().int().min(0).max(500000).default(0),
  duplicates_merged: z.number().int().min(0).max(500000).default(0),
  mode: z.enum(["upsert", "replace"]).default("upsert"),
  finalize: z.boolean().default(true),
  import_id: uuid,
  rows: z.array(alImportRowSchema).max(2000),
});
export type AlImportBatchInput = z.input<typeof alImportBatchSchema>;

export const alStudentResultSaveSchema = z.object({
  student_id: uuid,
  nic: z.string().trim().max(40).optional(),
  check_status: z.enum([
    "pending",
    "in_progress",
    "found",
    "not_found",
    "need_index",
    "called",
    "no_answer",
    "wrong_number",
    "skipped",
  ]),
  assigned_to: uuid.nullable().optional(),
  followup_notes: z.string().trim().max(2000).default(""),
  result_source: z
    .enum(["doenets_paste", "manual", "student_submission", "whatsapp_reply"])
    .nullable()
    .default("manual"),
  exam_index_number: z.string().trim().max(30).default(""),
  doe_name: z.string().trim().max(180).default(""),
  stream: z.string().trim().max(80).default(""),
  ict_grade: alGradeEnum.default(""),
  subjects: z.array(alSubjectGradeSchema).max(8).default([]),
  general_english_grade: alGradeEnum.default(""),
  common_general_test: z.string().trim().max(20).default(""),
  z_score: z.number().min(-5).max(5).nullable().default(null),
  district_rank: z.number().int().min(1).max(500000).nullable().default(null),
  island_rank: z.number().int().min(1).max(500000).nullable().default(null),
  result_summary: z.string().trim().max(120).default(""),
  raw_result_paste: z.string().trim().max(6000).default(""),
  result_verified: z.boolean().default(false),
  /** The student agreed that PA ICT may keep this result. */
  consent: z.boolean().default(false),
});
export type AlStudentResultSaveInput = z.input<typeof alStudentResultSaveSchema>;

export const alAssignStudentsSchema = z.object({
  campaign_id: uuid,
  student_ids: z.array(uuid).min(1, "Select at least one student").max(2000),
  assignee: uuid.nullable(),
});
export type AlAssignStudentsInput = z.input<typeof alAssignStudentsSchema>;

export const alCheckAgainSchema = z.object({
  campaign_id: uuid,
  student_ids: z.array(uuid).min(1, "Select at least one student").max(2000),
});
export type AlCheckAgainInput = z.input<typeof alCheckAgainSchema>;

export const alExportLogSchema = z.object({
  campaign_id: uuid,
  students: z.number().int().min(0).max(100_000),
  contacts: z.boolean(),
});
export type AlExportLogInput = z.input<typeof alExportLogSchema>;

export const alAutoDistributeSchema = z.object({
  campaign_id: uuid,
  member_ids: z.array(uuid).min(1, "Choose at least one team member").max(100),
  preset: z.enum(["quality", "strict", "enrolled", "all"]).default("quality"),
  only_unassigned: z.boolean().default(true),
  only_valid_nic: z.boolean().default(false),
});
export type AlAutoDistributeInput = z.input<typeof alAutoDistributeSchema>;

export const alClaimNextSchema = z.object({
  campaign_id: uuid,
  preset: z.enum(["quality", "strict", "enrolled", "all"]).default("quality"),
});
export type AlClaimNextInput = z.input<typeof alClaimNextSchema>;

export const alHelperSchema = z.object({ campaign_id: uuid, user_id: uuid });
export type AlHelperInput = z.input<typeof alHelperSchema>;

export const alPublicSubmissionSchema = z.object({
  token: uuid,
  student_name: trimmed(2, 180, "Full name"),
  nic: z.string().trim().max(40).default(""),
  phone: requiredPhone("WhatsApp / Mobile number"),
  email: z.string().trim().max(200).default(""),
  school: z.string().trim().max(200).default(""),
  district: z.string().trim().max(80).default(""),
  exam_index_number: trimmed(4, 30, "Exam Index Number"),
  stream: z.string().trim().max(80).default(""),
  ict_grade: alGradeEnum.default(""),
  subjects: z.array(alSubjectGradeSchema).max(8).default([]),
  general_english_grade: alGradeEnum.default(""),
  common_general_test: z.string().trim().max(20).default(""),
  z_score: z.number().min(-5).max(5).nullable().default(null),
  district_rank: z.number().int().min(1).max(500000).nullable().default(null),
  island_rank: z.number().int().min(1).max(500000).nullable().default(null),
  result_summary: z.string().trim().max(120).default(""),
  raw_result_paste: z.string().trim().max(6000).default(""),
  student_message: z.string().trim().max(1000).default(""),
  consent: z.literal(true, { error: "Please tick the box to agree that PA ICT may keep your result." }),
});
export type AlPublicSubmissionInput = z.input<typeof alPublicSubmissionSchema>;

export const alApproveSubmissionSchema = z.object({
  submission_id: uuid,
  target_student_id: uuid.nullable().default(null),
  create_if_unmatched: z.boolean().default(false),
  note: z.string().trim().max(500).default(""),
});
export type AlApproveSubmissionInput = z.input<typeof alApproveSubmissionSchema>;

export const alMessageSaveSchema = z.object({
  campaign_id: uuid,
  message: z.string().trim().max(2000, "Keep the message under 2,000 characters."),
});
export type AlMessageSaveInput = z.input<typeof alMessageSaveSchema>;

export const alRejectSubmissionSchema = z.object({
  submission_id: uuid,
  note: z.string().trim().max(500).default(""),
});
export type AlRejectSubmissionInput = z.input<typeof alRejectSubmissionSchema>;

// ---------------------------------------------------------------- student details (exam marking)
// Loose on purpose: the database says what is wrong with each row, so one bad row never stops the file.
export const detailsImportSchema = z.object({
  rows: z
    .array(
      z.object({
        row_no: z.int(),
        name: z.string().max(500),
        email: z.string().max(500),
        student_no: z.string().max(100),
        exam_year: z.int(),
        district: z.string().max(500),
        papers_written: z.int().nullable(),
        seen: z.record(z.string().max(40), z.unknown()).optional(),
      }),
    )
    .min(1, "There are no students to send")
    .max(1000, "Send up to 1,000 students at a time"),
  save: z.boolean(),
});
export const examYearsSchema = z.array(z.int()).min(1).max(30);
export type DetailsImportInput = z.infer<typeof detailsImportSchema>;

export const studentDetailSchema = z.object({
  id: uuid.nullable(),
  no: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === "" || /^[0-9A-Z][0-9A-Z/-]{0,29}$/.test(v), "The ID can only have letters, numbers, / and -"),
  name: trimmed(1, 180, "Name"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(200, "Email must be at most 200 characters")
    .refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Enter a full email address"),
  year: z.int("Choose an exam year").min(2020, "Choose an exam year").max(2040, "Choose an exam year"),
  district: optionalText(80, "District"),
  centre_id: uuid.nullable(),
  /** updated_at of the student when the form was opened; null for a new student. */
  seen: z.iso.datetime({ offset: true }).nullable(),
});
export type StudentDetailInput = z.infer<typeof studentDetailSchema>;

export const studentMergeSchema = z.object({ from: uuid, into: uuid });

// ------------------------------------------------------------------ Marks desk

// Whether a mark fits the paper is decided by the database, one mark at a time, so one bad mark never stops the others.
export const marksSaveSchema = z.object({
  examId: uuid,
  edits: z
    .array(
      z.object({
        studentId: uuid,
        partId: uuid,
        status: z.enum(["waiting", "marked", "missing"]),
        marks: z.number().nullable(),
        version: z.int().min(0),
        centreId: uuid.nullable(),
      }),
    )
    .min(1, "There are no marks to send")
    .max(200, "Send up to 200 marks at a time"),
});

export const openExamSchema = z.object({
  examId: uuid,
  passPercent: z
    .number("Type the pass mark")
    .min(0, "The pass mark must be between 0 and 100")
    .max(100, "The pass mark must be between 0 and 100"),
  grades: z.array(z.object({ grade: z.string().max(3), min: z.number("Type a mark for every grade") })).max(10),
  parts: z
    .array(
      z.object({
        id: uuid,
        max: z
          .number("Type the full marks")
          .positive("Full marks must be more than 0")
          .max(1000, "Full marks can be up to 1,000"),
      }),
    )
    .min(1, "This exam has no papers yet"),
});
export type OpenExamInput = z.infer<typeof openExamSchema>;

export const lockExamSchema = z.object({ examId: uuid, locked: z.boolean() });

export const addSheetsSchema = z.object({
  examId: uuid,
  students: z.array(uuid).min(1, "Choose the students").max(5000, "Add up to 5,000 students at a time"),
  centreId: uuid.nullable(),
});

export const takeOffSchema = addSheetsSchema.omit({ centreId: true });

export const answerSheetSchema = z.object({
  paperId: uuid,
  url: z
    .string()
    .trim()
    .max(500, "The link is too long")
    .refine(
      (v) => v === "" || /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{20,}/.test(v),
      "Paste the link of a Google sheet",
    ),
});

export const onlineCheckSchema = z.object({
  paperId: uuid,
  save: z.boolean(),
  /** An Operator's choice for rows that needed a look: sheet row to saved student. */
  picks: z
    .array(z.object({ row: z.int().min(2).max(100_000), student: uuid }))
    .max(3000)
    .default([]),
});

export const addMarkStudentSchema = z.object({
  examId: uuid,
  name: z.string().trim().max(180, "The name is too long"),
  no: z.string().trim().max(30, "The ID is too long"),
  centreId: uuid.nullable(),
});

/** A missing key leaves that one as it is. */
export const setSheetsSchema = z.object({
  examId: uuid,
  rows: z
    .array(
      z.object({
        studentId: uuid,
        centreId: uuid.nullable().optional(),
        remarks: z.string().trim().max(300, "A remark can have up to 300 letters").optional(),
      }),
    )
    .min(1, "Choose the students")
    .max(1000, "Change up to 1,000 students at a time"),
});

/** The emails and IDs of a marks file, to find their students. */
export const fileStudentsSchema = z.object({
  emails: z.array(z.string().max(200)).max(2000, "A file can have up to 2,000 students"),
  nos: z.array(z.string().max(30)).max(2000, "A file can have up to 2,000 students"),
});

export const exportMarksSchema = z.object({
  examId: uuid,
  kind: z.enum(["lms", "excel"]),
  /** The students in the file. */
  students: z.array(uuid).min(1, "There are no students to export").max(5000),
  emails: z.boolean(),
});

export const assignSchema = z.object({
  examId: uuid,
  parts: z.array(uuid).min(1, "Choose a paper").max(20),
  students: z.array(uuid).min(1, "Choose the students").max(5000),
  userId: uuid.nullable(),
});

export const shareSchema = z.object({
  examId: uuid,
  parts: z.array(uuid).min(1, "Choose a paper").max(20),
  users: z.array(uuid).min(1, "Choose who marks").max(50, "Choose up to 50 people"),
  centreId: uuid.nullable(),
  counts: z.array(z.int("Type whole numbers").min(0, "Type whole numbers")).max(50).nullable(),
});

export const setHallsSchema = z.object({ userId: uuid, centreIds: z.array(uuid).max(50, "Choose up to 50 halls") });

export const markCheckSchema = z.object({
  sheetId: uuid,
  partId: uuid,
  marks: z.number("Type a mark").min(0, "A mark cannot be below 0").max(1000, "This mark is too high"),
});
export const markFixSchema = markCheckSchema.omit({ marks: true });

export const paperCountSchema = z.object({
  examId: uuid,
  centreId: uuid,
  partId: uuid,
  received: z
    .int("Type a whole number")
    .min(0, "Type a number between 0 and 5,000")
    .max(5000, "Type a number between 0 and 5,000")
    .nullable(),
});

// --- Speed Post labels ---------------------------------------------------------------------------

const labelPhone = z.union([z.literal(""), z.string().trim().regex(/^0\d{9}$/, "Phone numbers are 10 digits starting with 0.")]);

export const postLabelCorrectSchema = z.object({
  parcel_id: uuid,
  rev: z.number().int().min(1),
  values: z.object({
    name: z.string().trim().min(1, "Enter a name.").max(300),
    address: z.string().trim().min(1, "Enter an address.").max(500),
    city: z.string().trim().max(100),
    phone1: labelPhone,
    phone2: labelPhone,
    ref: z.string().trim().max(300),
  }),
  address_book: z.boolean().default(false),
});
export type PostLabelCorrectInput = z.input<typeof postLabelCorrectSchema>;

export const postLabelJobSchema = z
  .object({
    round_id: uuid,
    scope: z.enum(["all", "tray", "specials", "selected"]),
    tray: z.number().int().min(1).nullable().default(null),
    ids: z.array(uuid).max(5000).nullable().default(null),
    mode: z.enum(["separate", "shared-specials", "mixed"]),
    layout: sheetLayoutSchema,
    first_slot: z.number().int().min(1).max(96),
    dividers: z.boolean(),
    reverse: z.boolean(),
    sheets: z.number().int().min(1).max(2000),
    reason: z.string().trim().max(200).nullable().default(null),
    request_id: uuid,
  })
  .refine((v) => v.scope !== "tray" || v.tray !== null, "Choose a tray.")
  .refine((v) => v.scope !== "selected" || (v.ids?.length ?? 0) > 0, "Choose at least one parcel.");
export type PostLabelJobInput = z.input<typeof postLabelJobSchema>;

export const postLabelsOnSchema = z.object({ round_id: uuid, trays: z.array(z.number().int().min(1)).min(1).max(5000), on: z.boolean() });
export type PostLabelsOnInput = z.input<typeof postLabelsOnSchema>;

export const postLabelLayoutSchema = z.object({ name: z.string().trim().min(1, "Name the layout.").max(60), layout: sheetLayoutSchema });
export const postSenderSchema = z.object({
  name: z.string().trim().min(1, "Enter the sender's name.").max(150),
  address: z.string().trim().min(1, "Enter the sender's address.").max(500),
  city: z.string().trim().max(100),
  phone1: labelPhone,
  phone2: labelPhone,
  layout: sheetLayoutSchema,
});
export type PostSenderInput = z.input<typeof postSenderSchema>;
export const postTightFitSchema = z.object({
  batch_id: uuid,
  key: z.string().regex(/^[0-9a-f]{64}$/),
  code: z.string().regex(/^[A-Z]{1,3}-\d{3,6}$/),
});

// --- Speed Post packing station ------------------------------------------------------------------

export const postTrayClaimSchema = z.object({
  round_id: uuid,
  tray: z.number().int().min(1),
  takeover: z.boolean().default(false),
});
export type PostTrayClaimInput = z.input<typeof postTrayClaimSchema>;

export const postTrayPackSchema = z.object({
  round_id: uuid,
  tray: z.number().int().min(1),
  qty: z.number().int("Enter a whole number.").min(1, "Pack at least one parcel.").max(5000),
  version: z.number().int().min(0),
  request_id: uuid,
});
export type PostTrayPackInput = z.input<typeof postTrayPackSchema>;

export const postTrayUndoSchema = z.object({
  round_id: uuid,
  tray: z.number().int().min(1),
  version: z.number().int().min(0),
  request_id: uuid,
});
export type PostTrayUndoInput = z.input<typeof postTrayUndoSchema>;

export const postRoundAssignSchema = z.object({
  round_id: uuid,
  staff_id: uuid,
  duty: z.enum(["pack", "label"]),
  on: z.boolean().default(true),
});
export type PostRoundAssignInput = z.input<typeof postRoundAssignSchema>;

/** The calling list, on the no-login progress page and inside A/L Results (lib/al-results/calls-server.ts). */
const alCallResult = {
  outcome: z.enum(["answered", "no_answer", "busy", "call_back", "wrong_number", "do_not_call"]).nullable(),
  callBackAt: z.iso.datetime({ offset: true }).nullable(),
  note: z.string().max(500, "Keep the note under 500 characters"),
};
const alCallerName = z.string().trim().min(2, "Add your name first").max(60, "Keep your name under 60 characters");
export const alCallsRequestSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("board"), device: uuid }),
  z.object({ op: z.literal("open"), device: uuid, caller: alCallerName, student: uuid }),
  z.object({ op: z.literal("release"), device: uuid, student: uuid }),
  z.object({
    op: z.literal("details"),
    device: uuid,
    caller: alCallerName,
    student: uuid,
    publishOk: z.boolean().nullable(),
    photoReceived: z.boolean(),
  }),
  z.object({
    op: z.literal("save"),
    device: uuid,
    caller: alCallerName,
    id: uuid,
    student: uuid,
    kind: z.enum(["call", "whatsapp"]),
    ageSeconds: z.number().int().min(0).max(100_000_000),
    ...alCallResult,
    undone: z.boolean(),
  }),
  // Signed-in editors only.
  z.object({ op: z.literal("fix"), device: uuid, student: uuid, call: uuid, ...alCallResult, removed: z.boolean() }),
]);
export type AlCallsRequest = z.infer<typeof alCallsRequestSchema>;

// ---------------------------------------------------------------- student issues
const issueKind = z.enum(["tute", "post", "payment", "lms", "paper", "returned", "other"]);
const issueWords = (label: string) => optionalText(1000, label);
const issueTutes = z.array(z.string().trim().min(1).max(120)).max(20);
const issueIds = z.array(uuid).min(1).max(200);
const issueYear = z.number({ error: "Choose the exam year" }).int().min(2020).max(2100);
/** Saved as digits with the country code. Empty is fine: some students write from someone else's phone. */
const issuePhone = z
  .string()
  .trim()
  .max(30)
  .transform((v, ctx) => {
    if (!v) return null;
    const norm = normalizeWaPhone(v);
    if (!norm) ctx.addIssue({ code: "custom", message: "Check the WhatsApp number, for example 0771234567" });
    return norm;
  });

export const issueAddSchema = z.object({
  id: uuid,
  year: issueYear,
  name: trimmed(1, 160, "The name"),
  phone: issuePhone,
  student_no: z.string().trim().regex(/^([0-9]{4,10})?$/, "A student ID has only digits"),
  kind: issueKind,
  details: trimmed(1, 1000, "The issue"),
  for: uuid.nullable(),
});
export type IssueAddInput = z.input<typeof issueAddSchema>;
/** The same from the student's own form. The number is needed there: it is how we answer. */
export const helpReportSchema = issueAddSchema.omit({ for: true }).extend({
  phone: issuePhone.refine((v) => v !== null, "Check the WhatsApp number"),
  kind: issueKind.exclude(["returned"]),
  /** They saw the ticket they have, and this is another problem. */
  other: z.boolean(),
});
export type HelpReport = z.input<typeof helpReportSchema>;
export const helpAnswerSchema = z.union([z.object({ stars: z.number().int().min(1).max(5) }), z.object({ again: trimmed(1, 1000, "The problem") })]);
/** The words of an issue: only the person who wrote it down corrects them. */
export const issueEditSchema = z.object({
  id: uuid,
  year: issueYear.nullable(),
  name: trimmed(1, 160, "The name"),
  phone: issuePhone,
  kind: issueKind,
  details: issueWords("The issue"),
});
export type IssueEditInput = z.input<typeof issueEditSchema>;
/** One cell. "from" is what the person saw, so a change somebody else made a moment before is never lost. */
export const issueCellSchema = z.object({
  id: uuid,
  field: z.enum(["status", "holder", "kind", "waybill", "student_no", "phone"]),
  from: z.string().max(60).nullable(),
  to: z.string().trim().max(60).nullable(),
});
export type IssueCellInput = z.input<typeof issueCellSchema>;
export const issueNoteSchema = z.object({ id: uuid, body: trimmed(1, 1000, "The note"), request: uuid });
export const issueEntrySchema = z.object({ entry: z.number().int().positive(), body: issueWords("The note") });
export const issueUndoSchema = z.object({ ids: issueIds });
export const issueImportSchema = z.object({
  rows: z
    .array(
      z.object({
        ref: z.string().min(1).max(60),
        year: z.number().int().min(2020).max(2100).nullable(),
        name: z.string().trim().min(1).max(160),
        phone: z.string().regex(/^[0-9]{9,15}$/).nullable(),
        kind: issueKind,
        details: z.string().max(1000),
        tutes: issueTutes,
        reported_on: isoDate,
        solved: z.boolean(),
        status: z.enum(["pending", "in_progress", "blocked", "resolved"]),
        person: z.string().max(120),
        waybill: z.string().max(40),
        sheet: z.record(z.string().max(120), z.string().max(4000)),
      }),
    )
    .min(1, "There are no issues in this file")
    .max(5000, "This file has too many rows"),
  people: z.record(z.string().max(120), uuid),
});
export type IssueImportInput = z.input<typeof issueImportSchema>;
