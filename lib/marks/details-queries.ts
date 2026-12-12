import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DETAILS_PAGE_SIZE, detailsSearch, type DetailsFilters } from "@/lib/marks/details-filters";
import { nameScore } from "@/lib/marks/names";
import { allRows } from "@/lib/supabase/all-rows";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

export type DetailStudent = {
  id: string;
  no: string | null;
  name: string;
  district: string;
  year: number;
  centreId: string | null;
  papers: number;
  toCheck: boolean;
  /** When the student last changed, sent back with an edit so an old page never overwrites a newer change. */
  updatedAt: string;
  /** Operators only. */
  email: string | null;
};
export type CohortCount = { year: number; students: number; noId: number; toCheck: number };
/** A centre no longer in use is still named for the students who have it. */
export type Centre = { id: string; name: string; active: boolean };
export type StudentMatch = {
  id: string;
  no: string | null;
  name: string;
  district: string;
  year: number;
  score: number;
};

export async function getDetailsPage(supabase: Client, f: DetailsFilters) {
  const search = detailsSearch(f.q);
  const byEmail = search && "email" in search;
  const from = (f.page - 1) * DETAILS_PAGE_SIZE;

  let list = supabase
    .from("mark_students")
    .select(
      byEmail
        ? "id, student_no, full_name, district, exam_year, centre_id, papers_written, to_check, updated_at, contact:mark_student_contacts!inner(email)"
        : "id, student_no, full_name, district, exam_year, centre_id, papers_written, to_check, updated_at, contact:mark_student_contacts(email)",
      { count: "exact" },
    );
  if (f.year) list = list.eq("exam_year", f.year);
  if (f.centreId) list = list.eq("centre_id", f.centreId);
  if (f.show === "no-id") list = list.is("student_no", null);
  if (f.show === "to-check") list = list.eq("to_check", true);
  if (search && "or" in search) list = list.or(search.or);
  if (search && "name" in search) list = list.ilike("full_name", search.name);
  if (byEmail) list = list.ilike("contact.email", search.email);

  const [page, summary, centres] = await Promise.all([
    list
      .order("exam_year", { ascending: false })
      .order("name_key")
      .order("id")
      .range(from, from + DETAILS_PAGE_SIZE - 1),
    supabase.rpc("mark_students_summary"),
    supabase.from("centres").select("id, name, is_active").order("sort_order").order("name"),
  ]);
  // PGRST103: a page past the end, for example from an old link. Show it as empty.
  if (page.error && page.error.code !== "PGRST103") throw new Error(page.error.message);
  if (summary.error) throw new Error(summary.error.message);
  if (centres.error) throw new Error(centres.error.message);

  const students: DetailStudent[] = (page.data ?? []).map((s) => ({
    id: s.id,
    no: s.student_no,
    name: s.full_name,
    district: s.district,
    year: s.exam_year,
    centreId: s.centre_id,
    papers: s.papers_written,
    toCheck: s.to_check,
    updatedAt: s.updated_at,
    email: [s.contact].flat()[0]?.email ?? null,
  }));
  const cohorts: CohortCount[] = (summary.data ?? []).map((c) => ({
    year: c.exam_year,
    students: c.students,
    noId: c.no_id,
    toCheck: c.to_check,
  }));
  return {
    students,
    total: page.count ?? 0,
    cohorts,
    centres: (centres.data ?? []).map((c): Centre => ({ id: c.id, name: c.name, active: c.is_active })),
  };
}

/**
 * The three students most likely to be this one, closest name first. A student to check is compared with
 * everyone, any other student only with those to check. Two different IDs are never the same student.
 */
export async function getStudentMatches(supabase: Client, studentId: string): Promise<StudentMatch[]> {
  const own = await supabase
    .from("mark_students")
    .select("name_key, student_no, to_check")
    .eq("id", studentId)
    .maybeSingle();
  if (own.error) throw new Error(own.error.message);
  if (!own.data) return [];
  const { name_key, student_no, to_check } = own.data;

  const others = await allRows((from, to) => {
    const list = supabase
      .from("mark_students")
      .select("id, student_no, full_name, name_key, district, exam_year")
      .neq("id", studentId);
    return (to_check ? list : list.eq("to_check", true)).order("id").range(from, to);
  });
  return (
    others
      .filter((s) => !student_no || !s.student_no || s.student_no === student_no)
      .map((s) => ({
        id: s.id,
        no: s.student_no,
        name: s.full_name,
        district: s.district,
        year: s.exam_year,
        score: nameScore(name_key, s.name_key),
      }))
      .filter((s) => s.score >= 0.6)
      // On a tie, the entry with a real ID is the one to keep.
      .sort((a, b) => b.score - a.score || Number(Boolean(b.no)) - Number(Boolean(a.no)) || b.year - a.year)
      .slice(0, 3)
  );
}
