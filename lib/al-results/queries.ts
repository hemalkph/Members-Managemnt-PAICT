import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { allRows } from "@/lib/supabase/all-rows";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  isCampaignToken,
  type AlCampaign,
  type AlResultSubmission,
  type AlStudent,
  type AlSubjectGrade,
  type AlTeamMember,
} from "@/lib/al-results/types";

function parseSubjectsJson(value: Json): AlSubjectGrade[] {
  if (!Array.isArray(value)) return [];
  const out: AlSubjectGrade[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    const grade = typeof obj.grade === "string" ? obj.grade.trim().toUpperCase() : "";
    if (name || grade) out.push({ name, grade });
  }
  return out;
}

type CampaignRow = Database["public"]["Tables"]["al_campaigns"]["Row"];
type StudentRow = Database["public"]["Tables"]["al_students"]["Row"];
type SubmissionRow = Database["public"]["Tables"]["al_result_submissions"]["Row"];

function mapCampaign(r: CampaignRow): AlCampaign {
  return {
    id: r.id,
    examYear: r.exam_year,
    title: r.title,
    publicToken: r.public_token,
    publicFormOpen: r.public_form_open,
    sourceFileName: r.source_file_name,
    importedAt: r.imported_at,
    rawRowCount: r.raw_row_count,
    duplicatesMerged: r.duplicates_merged,
    whatsappMessage: r.whatsapp_message ?? "",
  };
}

function mapStudent(r: StudentRow): AlStudent {
  return {
    id: r.id,
    campaignId: r.campaign_id,
    studentKey: r.student_key,
    fullName: r.full_name,
    email: r.email,
    alternateEmails: r.alternate_emails ?? [],
    nic: r.nic,
    nicStatus: r.nic_status,
    alternateNics: r.alternate_nics ?? [],
    mobile: r.mobile,
    mobileNorm: r.mobile_norm,
    whatsapp: r.whatsapp,
    whatsappNorm: r.whatsapp_norm,
    dateOfBirth: r.date_of_birth,
    gender: r.gender,
    district: r.district,
    school: r.school,
    institute: r.institute,
    address: r.address,
    lmsStudentIndex: r.lms_student_index,
    joinedDate: r.joined_date,
    shyBucket: r.shy_bucket,
    birthYear: r.birth_year,
    enrollments: r.enrollments,
    liveSessions: r.live_sessions,
    recordingsWatched: r.recordings_watched,
    studyHours: r.study_hours,
    papersWritten: r.papers_written,
    mergedCount: r.merged_count,
    sourceExamYear: r.source_exam_year,
    assignedTo: r.assigned_to,
    assignedAt: r.assigned_at,
    checkStatus: r.check_status,
    followupNotes: r.followup_notes,
    lastContactedAt: r.last_contacted_at,
    messagedAt: r.messaged_at ?? null,
    consentAt: r.consent_at ?? null,
    resultSource: r.result_source,
    examIndexNumber: r.exam_index_number,
    doeName: r.doe_name,
    stream: r.stream,
    ictGrade: r.ict_grade,
    subjects: parseSubjectsJson(r.subjects),
    generalEnglishGrade: r.general_english_grade,
    commonGeneralTest: r.common_general_test,
    zScore: r.z_score !== null && r.z_score !== undefined ? Number(r.z_score) : null,
    districtRank: r.district_rank,
    islandRank: r.island_rank,
    resultSummary: r.result_summary,
    rawResultPaste: r.raw_result_paste,
    resultVerified: r.result_verified,
    checkedBy: r.checked_by,
    checkedAt: r.checked_at,
    updatedAt: r.updated_at,
  };
}

function mapSubmission(r: SubmissionRow): AlResultSubmission {
  return {
    id: r.id,
    campaignId: r.campaign_id,
    matchedStudentId: r.matched_student_id,
    status: r.status,
    studentName: r.student_name,
    nic: r.nic,
    phone: r.phone,
    phoneNorm: r.phone_norm,
    email: r.email,
    school: r.school,
    district: r.district,
    examIndexNumber: r.exam_index_number,
    stream: r.stream,
    ictGrade: r.ict_grade,
    subjects: parseSubjectsJson(r.subjects),
    generalEnglishGrade: r.general_english_grade,
    commonGeneralTest: r.common_general_test,
    zScore: r.z_score !== null && r.z_score !== undefined ? Number(r.z_score) : null,
    districtRank: r.district_rank,
    islandRank: r.island_rank,
    resultSummary: r.result_summary,
    rawResultPaste: r.raw_result_paste,
    studentMessage: r.student_message,
    reviewedBy: r.reviewed_by,
    reviewedAt: r.reviewed_at,
    reviewNote: r.review_note,
    createdAt: r.created_at,
  };
}

export async function getAlCampaigns(supabase: SupabaseClient<Database>): Promise<AlCampaign[]> {
  const { data, error } = await supabase
    .from("al_campaigns")
    .select("*")
    .order("exam_year", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapCampaign);
}

export async function getAlTeamMembers(supabase: SupabaseClient<Database>): Promise<AlTeamMember[]> {
  const { data, error } = await supabase.rpc("al_results_team");
  if (error) return [];
  return (data ?? []).map((r) => ({
    id: r.id,
    fullName: r.full_name,
    isAdmin: r.is_admin,
  }));
}

export async function getAlCampaignStudents(
  supabase: SupabaseClient<Database>,
  campaignId: string,
): Promise<AlStudent[]> {
  const rows = await allRows<StudentRow>((from, to) =>
    supabase
      .from("al_students")
      .select("*")
      .eq("campaign_id", campaignId)
      .order("enrollments", { ascending: false })
      .order("full_name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  return rows.map(mapStudent);
}

export async function getAlCampaignSubmissions(
  supabase: SupabaseClient<Database>,
  campaignId: string,
): Promise<AlResultSubmission[]> {
  const rows = await allRows<SubmissionRow>((from, to) =>
    supabase
      .from("al_result_submissions")
      .select("*")
      .eq("campaign_id", campaignId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  );
  return rows.map(mapSubmission);
}

export type PublicCampaignInfo = {
  id: string;
  examYear: number;
  title: string;
  publicFormOpen: boolean;
};

/** Public (no-login) lookup by campaign token: returns only title/year/open flag, zero student PII. */
export async function getPublicAlCampaign(
  supabase: SupabaseClient<Database>,
  token: string,
): Promise<PublicCampaignInfo | null> {
  if (!isCampaignToken(token)) return null;
  const { data, error } = await supabase.rpc("al_public_campaign_info", { p_token: token });
  if (error || !data || data.length === 0) return null;
  const row = data[0];
  return {
    id: row.id,
    examYear: row.exam_year,
    title: row.title,
    publicFormOpen: row.public_form_open,
  };
}
