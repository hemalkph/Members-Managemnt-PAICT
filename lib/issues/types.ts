import type { Tables } from "@/lib/supabase/database.types";

export const ISSUE_KINDS = ["tute", "post", "payment", "lms", "paper", "returned", "other"] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];

/** The categories, named as in the Excel sheet, and what people usually write for each. */
export const KIND: Record<IssueKind, { label: string; words: string[] }> = {
  tute: { label: "Missing Tute", words: [] },
  post: { label: "Tute Dispatch", words: ["Parcel did not arrive", "Wrong address"] },
  payment: { label: "Payment Issue", words: ["Paid, no access yet", "Paid for the wrong month", "Half card"] },
  lms: { label: "LMS Access", words: ["Cannot log in", "Class is not showing", "Wrong WhatsApp number"] },
  paper: { label: "Paper Issue", words: ["Paper did not come", "Marks did not come"] },
  returned: { label: "Returned", words: ["Parcel came back"] },
  other: { label: "Other", words: [] },
};

export const ISSUE_STATUSES = ["pending", "in_progress", "blocked", "resolved"] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];
export const STATUS: Record<IssueStatus, string> = {
  pending: "Pending",
  in_progress: "In Progress",
  blocked: "Blocked",
  resolved: "Resolved",
};

/** The cells anybody on the team can change. */
export type IssueField = "status" | "holder" | "kind" | "waybill" | "student_no" | "phone";
/** student: whose ID was written, when we know it. */
export type CellAnswer = { saved: boolean; value: string | null; by?: string | null; student?: string | null };
export type ImportAnswer = { added: number; updated: number; same: number; renumbered: { ref: string; ticket: string }[] };

type Row = Tables<"student_issues">;
/** The newest thing somebody did. "sheet" is the "Last Action Taken" cell of a row nobody touched here yet. */
export type LastStep = {
  kind: Entry["kind"] | "sheet";
  by?: string;
  at?: string | null;
  to?: string | null;
  field?: string | null;
  old?: string | null;
  new?: string | null;
  body?: string;
};
/** An issue as the lists use it. The Excel cells only come with one opened issue. */
export type Issue = Omit<Row, "sheet">;
export type Entry = Omit<Tables<"student_issue_entries">, "was" | "request_id">;

export const ISSUE_COLS =
  "id, no, ticket, status, exam_year, student_name, phone, student_no, kind, details, tutes, tutes_done, waybill, last_note, last_note_by, last_step, reported_on, waiting_since, state, holder, held_at, later_until, solved_by, solved_at, created_by, created_at, updated_at, removed_at, sheet_ref, link, from_student, photo";
export const ENTRY_COLS =
  "id, issue_id, kind, author, author_name, body, tutes, waybill, to_user, to_name, until, at, edited_at, removed_at, from_sheet, field, old_value, new_value";

export type Teammate = { id: string; name: string; owner: boolean };
export type IssuesSetup = {
  role: "owner" | "member";
  team: Teammate[];
  tutes: string[];
  /** Issue id to the one student ID its name and exam year fit. A person confirms each. */
  guesses: Record<string, string>;
  help: HelpSetup;
};
/** The student form as the team sees it. */
export type HelpSetup = {
  /** "https://the-students-address", or null while there is none. */
  url: string | null;
  open: boolean;
  /** Issue id to whose student ID it really is, when the names do not fit. */
  names: Record<string, string>;
  /** Only main admins get these two: the stars of an issue, and of everything a person resolved. */
  stars?: Record<string, number>;
  people?: Record<string, { stars: number; n: number }>;
};

export type FoundStudent = { name: string; phone: string | null; student_no: string | null; year: number | null; places: string[] };
export type Found = { students: FoundStudent[]; issues: Issue[] };

/** What the system knows about the student of an issue. */
export type About = {
  paid: { class: string; months: string[] }[];
  parcels: { month: string; status: string; tracking: string | null; handed_over_at: string | null; tutes: string[] }[];
  given: { tute: string; owed: boolean; on: string | null }[];
  others: Pick<Issue, "id" | "ticket" | "kind" | "details" | "tutes" | "status" | "reported_on">[];
};
/** What else came from the connection of a student's report, and nobody has touched yet. Only for main admins. */
export type SameSender = { blocked: boolean; reports: { id: string; ticket: string; name: string; details: string }[] };
export type IssueDetail = { sender: SameSender | null; issue: Issue; sheet: Record<string, string> | null; entries: Entry[]; about: About; /** A private link to the student's photo, good for ten minutes. */ photo: string | null };

export type HistoryEntry = Entry & { issue: Pick<Issue, "id" | "ticket" | "student_name" | "kind" | "details" | "tutes"> };
