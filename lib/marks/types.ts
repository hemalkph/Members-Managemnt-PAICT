// What the Marks desk works with, on the server and in the browser.

export type StudentLite = {
  id: string;
  no: string | null;
  name: string;
  district: string;
  year: number;
  centreId: string | null;
  toCheck: boolean;
};

/** "missing" is shown as Did not write. An empty box always means nobody has decided yet. */
export type EntryStatus = "waiting" | "marked" | "missing";

export type Part = { id: string; name: string; max: number; kind: "mcq" | "essay" | "other" };

export type Entry = {
  partId: string;
  status: EntryStatus;
  marks: number | null;
  version: number;
  assignedTo: string | null;
  assignedBy: string | null;
  assignedAt: string | null;
  markedBy: string | null;
  markedAt: string | null;
};

export type SheetRow = {
  student: StudentLite;
  /** null while the student is not on the exam yet. */
  sheetId: string | null;
  centreId: string | null;
  remarks: string;
  addedBy: string | null;
  entries: Record<string, Entry>;
};

export type GradeStep = { grade: string; min: number };

export type ExamConfig = {
  examId: string;
  label: string;
  year: number | null;
  parts: Part[];
  passPercent: number;
  /** From the best grade to the lowest, which starts at 0. */
  grades: GradeStep[];
  state: "open" | "locked";
};

export type TeamMember = {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  roleNames: string[];
  markingRole: boolean;
  canEdit: boolean;
  /** The halls they mark. null for an Operator: every hall. */
  halls: string[] | null;
  /** Empty for markers and viewers. */
  daysOff: { from: string; to: string }[];
};

/** The person at the desk. */
export type Me = { id: string; operator: boolean; canEnter: boolean; halls: TeamMember["halls"] };

/** A student with no hall yet can be marked by anyone. */
export const marksIn = (halls: TeamMember["halls"], centreId: string | null) => !halls || !centreId || halls.includes(centreId);

/** For an Operator: the members they can give halls to. */
export type HallPeople = {
  people: {
    id: string;
    fullName: string;
    avatarUrl: string | null;
    roleNames: string[];
    operator: boolean;
    readOnly: boolean;
    halls: string[];
  }[];
  /** This Operator can make any member a marker. */
  canAdd: boolean;
  /** The setting that lets every Operator do it. Only a main admin changes it. */
  operatorsAdd: boolean;
};

/** An answer a student sent through the paper's online Form, kept on Google Drive. */
export type Answer = { sheetId: string; partId: string; file: string; sentAt: string | null; sentCount: number };
/** A paper of the exam that can have an online sheet. */
export type AnswerSheet = { paperId: string; title: string; part: "mcq" | "essay"; url: string | null; checkedAt: string | null };

export type PaperCount = { centreId: string; partId: string; received: number };

export type SaveResult = {
  studentId: string;
  partId: string;
  sheetId: string | null;
  status: EntryStatus;
  marks: number | null;
  version: number;
  result: "saved" | "clash" | "not_yours" | "refused";
  reason: string | null;
  byName: string | null;
};

/** A paper nobody has touched has no row in the database. */
export function entryOf(row: SheetRow, partId: string): Entry {
  return (
    row.entries[partId] ?? {
      partId,
      status: "waiting",
      marks: null,
      version: 0,
      assignedTo: null,
      assignedBy: null,
      assignedAt: null,
      markedBy: null,
      markedAt: null,
    }
  );
}

export function partKind(name: string): Part["kind"] {
  const mcq = /\bmcq\b/i.test(name);
  const essay = /essay|\bse\b/i.test(name);
  return mcq === essay ? "other" : mcq ? "mcq" : "essay";
}
