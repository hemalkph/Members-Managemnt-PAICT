import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { allRows } from "@/lib/supabase/all-rows";
import { mapStudent, parseSubjectsJson } from "@/lib/al-results/map-student";
import type { Database } from "@/lib/supabase/database.types";
import {
  isCampaignToken,
  type AlCampaign,
  type AlResultSubmission,
  type AlStudent,

  type AlTeamMember,
} from "@/lib/al-results/types";

type CampaignRow = Database["public"]["Tables"]["al_campaigns"]["Row"];
type StudentRow = Database["public"]["Tables"]["al_students"]["Row"];
type SubmissionRow = Database["public"]["Tables"]["al_result_submissions"]["Row"];

function mapCampaign(r: CampaignRow): AlCampaign {
  return {
    id: r.id,
    examYear: r.exam_year,
    title: r.title,
    publicToken: r.public_token,
    progressToken: r.progress_token ?? null,
    progressContacts: r.progress_contacts ?? false,
    progressCalling: r.progress_calling ?? false,
    publicFormOpen: r.public_form_open,
    sourceFileName: r.source_file_name,
    importedAt: r.imported_at,
    rawRowCount: r.raw_row_count,
    duplicatesMerged: r.duplicates_merged,
    whatsappMessage: r.whatsapp_message ?? "",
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

/** Everyone who can be handed this batch's students: A/L editors and the batch's helpers. */
export async function getAlTeamMembers(supabase: SupabaseClient<Database>, campaignId: string | null): Promise<AlTeamMember[]> {
  if (campaignId) {
    const { data, error } = await supabase.rpc("al_campaign_team", { p_campaign: campaignId });
    if (!error) {
      return (data ?? []).map((r) => ({ id: r.id, fullName: r.full_name, isAdmin: r.is_admin, isHelper: r.is_helper }));
    }
  }
  // Before the helpers migration runs (or with no batch yet): editors only.
  const { data, error } = await supabase.rpc("al_results_team");
  if (error) return [];
  return (data ?? []).map((r) => ({ id: r.id, fullName: r.full_name, isAdmin: r.is_admin, isHelper: false }));
}

/** A helper's batches: only the title and year are known to them. */
export async function getAlHelperCampaigns(supabase: SupabaseClient<Database>): Promise<AlCampaign[]> {
  const { data, error } = await supabase.rpc("al_my_helper_campaigns");
  if (error) return [];
  return (data ?? []).map((r) => ({
    id: r.id,
    examYear: r.exam_year,
    title: r.title,
    publicToken: "",
    progressToken: null,
    progressContacts: false,
    progressCalling: false,
    publicFormOpen: false,
    sourceFileName: "",
    importedAt: null,
    rawRowCount: 0,
    duplicatesMerged: 0,
    whatsappMessage: "",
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

export type AlProgressSnapshot = {
  campaign: { id: string; title: string; examYear: number };
  team: AlTeamMember[];
  students: AlStudent[];
};

type ProgressJson = {
  campaign: { id: string; title: string; exam_year: number };
  team: { id: string; full_name: string; is_helper: boolean }[];
  students: Partial<StudentRow>[];
};

// The progress link sends only the fields the analytics draw; everything else reads as empty.
const PROGRESS_BLANK_ROW: Omit<StudentRow, "id" | "campaign_id" | "full_name"> = {
  student_key: "",
  email: "",
  alternate_emails: [],
  nic: "",
  nic_status: "missing",
  alternate_nics: [],
  mobile: "",
  mobile_norm: null,
  whatsapp: "",
  whatsapp_norm: null,
  messaged_at: null,
  consent_at: null,
  last_import_id: null,
  date_of_birth: null,
  gender: "",
  district: "",
  school: "",
  institute: "",
  address: "",
  lms_student_index: "",
  joined_date: "",
  shy_bucket: "unknown",
  birth_year: null,
  enrollments: 0,
  live_sessions: 0,
  recordings_watched: 0,
  study_hours: 0,
  papers_written: 0,
  merged_count: 1,
  source_exam_year: "",
  assigned_to: null,
  assigned_at: null,
  check_status: "pending",
  followup_notes: "",
  last_contacted_at: null,
  result_source: null,
  exam_index_number: "",
  doe_name: "",
  stream: "",
  ict_grade: "",
  subjects: [],
  general_english_grade: "",
  common_general_test: "",
  z_score: null,
  district_rank: null,
  island_rank: null,
  result_summary: "",
  raw_result_paste: "",
  result_verified: false,
  checked_by: null,
  checked_at: null,
  result_reset_at: null,
  created_at: "",
  updated_at: "",
};

/** One batch for whoever holds its progress link; contact details arrive blank. Null when the link is off or old. */
export async function getAlProgressSnapshot(
  supabase: SupabaseClient<Database>,
  token: string,
): Promise<AlProgressSnapshot | null> {
  if (!isCampaignToken(token)) return null;
  const { data, error } = await supabase.rpc("al_progress_snapshot", { p_token: token.trim() });
  if (error || !data) return null;
  const snap = data as unknown as ProgressJson;
  return {
    campaign: { id: snap.campaign.id, title: snap.campaign.title, examYear: snap.campaign.exam_year },
    team: snap.team.map((m) => ({ id: m.id, fullName: m.full_name, isAdmin: false, isHelper: m.is_helper })),
    students: snap.students.map((r) => mapStudent({ ...PROGRESS_BLANK_ROW, ...r } as StudentRow)),
  };
}

/** Whether calling is switched on for this link. */
export async function getAlProgressCalling(supabase: SupabaseClient<Database>, token: string): Promise<boolean> {
  if (!isCampaignToken(token)) return false;
  // Null while it is off. No browser has the all-zero id, so nobody's call ids are read here.
  const { data } = await supabase.rpc("al_calls_board", { p_token: token.trim(), p_device: "00000000-0000-0000-0000-000000000000" });
  return data !== null;
}
