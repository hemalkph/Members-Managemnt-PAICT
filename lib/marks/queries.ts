import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { signedAvatarUrls } from "@/lib/core/storage";
import { toConfig, toCounts, toRows, type Changes } from "@/lib/marks/desk";
import type { Centre } from "@/lib/marks/details-queries";
import { DEFAULT_MAX } from "@/lib/marks/score";
import type { Answer, AnswerSheet, ExamConfig, HallPeople, PaperCount, SheetRow, StudentLite, TeamMember } from "@/lib/marks/types";
import { allRows } from "@/lib/supabase/all-rows";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;
const ID_CHUNK = 100; // ids in one web address

export type DeskExam = { id: string; name: string; batch: string; date: string | null; state: "open" | "locked" | null };
export type DeskData = {
  config: ExamConfig;
  rows: SheetRow[];
  /** Everyone who can sit this exam: its exam year, and anyone else already on it. */
  students: StudentLite[];
  counts: PaperCount[];
  now: string;
  sheetsKey: string;
  answers: Answer[];
  answerSheets: AnswerSheet[];
};
export type ExamPapers = { id: string; name: string; max: number }[];

const year = (batch: string, date: string | null) => Number(/20[234]\d/.exec(batch)?.[0] ?? date?.slice(0, 4)) || null;

/** Exams opened for marking, and for Operators the active ones that are not. Newest first. */
export async function getDeskExams(supabase: Client, operator: boolean): Promise<DeskExam[]> {
  const [opened, exams, batches] = await Promise.all([
    supabase.from("mark_exams").select("exam_id, state"),
    supabase.from("exams").select("id, name, batch_id, exam_date, is_active").order("exam_date", { ascending: false }).order("name"),
    supabase.from("batches").select("id, name"),
  ]);
  for (const r of [opened, exams, batches]) if (r.error) throw new Error(r.error.message);
  const state = new Map(opened.data!.map((x) => [x.exam_id, x.state]));
  const batch = new Map(batches.data!.map((b) => [b.id, b.name]));
  return exams
    .data!.filter((e) => state.has(e.id) || (operator && e.is_active))
    .map((e) => ({ id: e.id, name: e.name, batch: batch.get(e.batch_id) ?? "", date: e.exam_date, state: state.get(e.id) ?? null }));
}

/** The exam to show first: the one asked for, the last one used, then the open one nearest to today. */
export function pickExam(exams: DeskExam[], asked: (string | null)[], today: string): DeskExam | null {
  const opened = exams.filter((e) => e.state);
  for (const id of asked) {
    const exam = opened.find((e) => e.id === id);
    if (exam) return exam;
  }
  const away = (e: DeskExam) => (e.date ? Math.abs(Date.parse(e.date) - Date.parse(today)) : Infinity);
  const open = opened.filter((e) => e.state === "open");
  return [...(open.length ? open : opened)].sort((a, b) => away(a) - away(b) || 0)[0] ?? null;
}

const STUDENT = "id, student_no, full_name, district, exam_year, centre_id, to_check" as const;
type StudentRow = Pick<
  Database["public"]["Tables"]["mark_students"]["Row"],
  "id" | "student_no" | "full_name" | "district" | "exam_year" | "centre_id" | "to_check"
>;
export const toStudent = (s: StudentRow): StudentLite => ({
  id: s.id,
  no: s.student_no,
  name: s.full_name,
  district: s.district,
  year: s.exam_year,
  centreId: s.centre_id,
  toCheck: s.to_check,
});

/** Every saved student of these exam years. */
export async function getSavedStudents(supabase: Client, years: number[]): Promise<StudentLite[]> {
  const rows = await allRows((from, to) =>
    supabase.from("mark_students").select(STUDENT).in("exam_year", years).order("id").range(from, to),
  );
  return rows.map(toStudent);
}

/** Everything the desk works with for one exam. null when the exam is not open for marking. */
/** everyone: also every student of the exam year, for searching. The Papers pages only need who is on the exam. */
export async function getDesk(supabase: Client, exam: DeskExam, everyone = true): Promise<DeskData | null> {
  const examYear = year(exam.batch, exam.date);
  const [all, ofYear, answers, answerSheets] = await Promise.all([
    supabase.rpc("mark_changes", { p_exam: exam.id, p_since: null }),
    examYear && everyone
      ? allRows((from, to) =>
          supabase.from("mark_students").select(STUDENT).eq("exam_year", examYear).order("id").range(from, to),
        )
      : [],
    getAnswers(supabase, exam.id),
    getAnswerSheets(supabase, exam.id),
  ]);
  if (all.error) throw new Error(all.error.message);
  if (!all.data) return null;
  const changes = all.data as unknown as Changes;

  const students = new Map(ofYear.map((s) => [s.id, toStudent(s)]));
  const others = changes.sheets.map((s) => s.student_id).filter((id) => !students.has(id));
  const chunks = Array.from({ length: Math.ceil(others.length / ID_CHUNK) }, (_, i) =>
    supabase.from("mark_students").select(STUDENT).in("id", others.slice(i * ID_CHUNK, (i + 1) * ID_CHUNK)),
  );
  for (const r of await Promise.all(chunks)) {
    if (r.error) throw new Error(r.error.message);
    for (const s of r.data) students.set(s.id, toStudent(s));
  }
  return {
    config: { examId: exam.id, label: exam.name, year: examYear, ...toConfig(changes) },
    rows: toRows(changes, students),
    students: [...students.values()],
    counts: toCounts(changes),
    now: changes.now,
    sheetsKey: changes.sheets_key,
    answers,
    answerSheets,
  };
}

/** The online answers of an exam, one per student and part. */
export async function getAnswers(supabase: Client, examId: string): Promise<Answer[]> {
  const rows = await allRows((from, to) =>
    supabase
      .from("mark_answers")
      .select("sheet_id, part_id, file_id, sent_at, sent_count, mark_sheets!inner(exam_id)")
      .eq("mark_sheets.exam_id", examId)
      .order("sheet_id")
      .range(from, to),
  );
  return rows.map((a) => ({ sheetId: a.sheet_id, partId: a.part_id, file: a.file_id, sentAt: a.sent_at, sentCount: a.sent_count }));
}

/** The exam's MCQ and SE & Essay papers, with their online sheet link if one is kept. Empty before migration 100. */
export async function getAnswerSheets(supabase: Client, examId: string): Promise<AnswerSheet[]> {
  const { data, error } = await supabase.rpc("mark_answer_sheets", { p_exam: examId });
  if (error) return [];
  return data.map((p) => ({
    paperId: p.paper_id,
    title: p.title,
    part: p.part === "mcq" ? "mcq" : "essay",
    url: p.url,
    checkedAt: p.checked_at,
  }));
}

/** Who marks, and the halls. The same for every exam, so it is read once when the page opens. */
export async function getTeamAndCentres(supabase: Client): Promise<{
  team: TeamMember[];
  centres: Centre[];
  /** The halls of every marker. */
  hallsOf: Map<string, string[]>;
}> {
  const [team, halls, centres] = await Promise.all([
    supabase.rpc("mark_team"),
    supabase.rpc("mark_marker_halls"),
    supabase.from("centres").select("id, name, is_active").order("sort_order").order("name"),
  ]);
  if (team.error) throw new Error(team.error.message);
  if (halls.error) throw new Error(halls.error.message);
  const hallsOf = new Map(halls.data.map((h) => [h.user_id, h.halls]));
  if (centres.error) throw new Error(centres.error.message);
  const avatars = await signedAvatarUrls(supabase, team.data.map((m) => m.avatar_path));
  return {
    hallsOf,
    team: team.data.map((m) => ({
      id: m.id,
      fullName: m.full_name,
      avatarUrl: (m.avatar_path && avatars.get(m.avatar_path)) ?? null,
      roleNames: m.role_names,
      markingRole: m.marking_role,
      canEdit: m.can_edit,
      // Nobody else can enter marks without a hall, so this is an Operator.
      halls: hallsOf.get(m.id) ?? (m.can_edit ? null : []),
      daysOff: m.days_off as TeamMember["daysOff"],
    })),
    centres: centres.data.map((c) => ({ id: c.id, name: c.name, active: c.is_active })),
  };
}

/** For an Operator: who can be given halls. */
export async function getHallPeople(supabase: Client): Promise<HallPeople> {
  const { data, error } = await supabase.rpc("mark_halls_view");
  if (error) throw new Error(error.message);
  const view = data as {
    can_add: boolean;
    operators_add: boolean;
    people: {
      id: string;
      full_name: string;
      avatar_path: string | null;
      role_names: string[];
      operator: boolean;
      read_only: boolean;
      halls: string[];
    }[];
  };
  const avatars = await signedAvatarUrls(supabase, view.people.map((p) => p.avatar_path));
  return {
    canAdd: view.can_add,
    operatorsAdd: view.operators_add,
    people: view.people.map((p) => ({
      id: p.id,
      fullName: p.full_name,
      avatarUrl: (p.avatar_path && avatars.get(p.avatar_path)) ?? null,
      roleNames: p.role_names,
      operator: p.operator,
      readOnly: p.read_only,
      halls: p.halls,
    })),
  };
}

/** The papers of every exam that can still be opened, with the full marks to start from. */
export async function getExamPapers(supabase: Client, examIds: string[]): Promise<Record<string, ExamPapers>> {
  if (!examIds.length) return {};
  const { data, error } = await supabase
    .from("exam_parts")
    .select("id, exam_id, name, max_marks, sort_order")
    .in("exam_id", examIds)
    .order("sort_order")
    .order("name");
  if (error) throw new Error(error.message);
  const out: Record<string, ExamPapers> = {};
  for (const p of data) (out[p.exam_id] ??= []).push({ id: p.id, name: p.name, max: p.max_marks });
  // The owner's rule: two papers are out of 50 each, also where the exam still says 100.
  for (const papers of Object.values(out))
    if (papers.length === 2) for (const p of papers) if (p.max === 100) p.max = DEFAULT_MAX;
  return out;
}
