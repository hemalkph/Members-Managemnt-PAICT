import type { Database, Json } from "@/lib/supabase/database.types";
import type { AlStudent, AlSubjectGrade } from "@/lib/al-results/types";

export type StudentRow = Database["public"]["Tables"]["al_students"]["Row"];

/** Shared by the server load and live updates, so both read a row the same way. */
export function parseSubjectsJson(value: Json): AlSubjectGrade[] {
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

export function mapStudent(r: StudentRow): AlStudent {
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
    resultResetAt: r.result_reset_at ?? null,
    updatedAt: r.updated_at,
  };
}
