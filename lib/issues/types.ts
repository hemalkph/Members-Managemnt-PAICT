import type { Tables } from "@/lib/supabase/database.types";

export const ISSUE_KINDS = ["tute", "post", "payment", "lms", "paper", "other"] as const;
export type IssueKind = (typeof ISSUE_KINDS)[number];

/** The words of each kind: its name, what people usually write, and what usually solves it. */
export const KIND: Record<IssueKind, { label: string; words: string[]; answers: string[] }> = {
  tute: { label: "Missing tute", words: [], answers: ["Sent by Speed Post", "Given in class", "Sent the PDF"] },
  post: {
    label: "Speed Post",
    words: ["Parcel came back", "Did not arrive", "Wrong address"],
    answers: ["Sent again", "Address corrected", "Collected in class"],
  },
  payment: {
    label: "Payment",
    words: ["Paid, no access yet", "Paid for the wrong month", "Half card"],
    answers: ["Payment checked, access given", "Moved to the right month"],
  },
  lms: {
    label: "LMS",
    words: ["Cannot log in", "Class is not showing", "Wrong WhatsApp number"],
    answers: ["Access given", "Number corrected", "New password sent"],
  },
  paper: { label: "Paper", words: ["Paper did not come", "Marks did not come"], answers: ["Paper sent", "Marks sent"] },
  other: { label: "Something else", words: [], answers: ["Answered on WhatsApp"] },
};

/** An issue as the lists use it. The Excel cells only come with one opened issue. */
export type Issue = Omit<Tables<"student_issues">, "sheet">;
export type Entry = Omit<Tables<"student_issue_entries">, "was" | "request_id">;

export const ISSUE_COLS =
  "id, no, exam_year, student_name, phone, student_no, kind, details, tutes, tutes_done, reported_on, waiting_since, state, holder, held_at, later_until, solved_by, solved_at, created_by, created_at, updated_at, removed_at, sheet_ref";
export const ENTRY_COLS =
  "id, issue_id, kind, author, author_name, body, tutes, waybill, to_user, to_name, until, at, edited_at, removed_at, from_sheet";

export type IssueJob = "whatsapp" | "lms";
export type Teammate = { id: string; name: string; job: IssueJob | null; owner: boolean; solved_week: number };
export type IssuesSetup = { role: "owner" | "member"; team: Teammate[]; tutes: string[] };

export type FoundStudent = { name: string; phone: string | null; student_no: string | null; year: number | null; places: string[] };
export type Found = { students: FoundStudent[]; issues: Issue[] };

/** What the system knows about the student of an issue. */
export type About = {
  paid: { class: string; months: string[] }[];
  parcels: { month: string; status: string; tracking: string | null; handed_over_at: string | null; tutes: string[] }[];
  given: { tute: string; owed: boolean; on: string | null }[];
  others: Pick<Issue, "id" | "kind" | "details" | "tutes" | "state" | "reported_on">[];
};
export type IssueDetail = { issue: Issue; sheet: Record<string, string> | null; entries: Entry[]; about: About };

export type HistoryEntry = Entry & { issue: Pick<Issue, "id" | "student_name" | "kind" | "details" | "tutes" | "state"> };

export type SolveOutcome = "solved" | "part" | "taken" | "already" | "nothing";
