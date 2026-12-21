import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getAlProgressSnapshot } from "@/lib/al-results/queries";

const TOKEN = "0b6f8a52-5c0e-4a8e-9d3b-2f7c1e9a4d10";

function fakeClient(result: unknown) {
  const rpc = vi.fn(async () => ({ data: result, error: null }));
  return { client: { rpc } as never, rpc };
}

const studentRow = {
  id: "11111111-1111-4111-8111-111111111111",
  campaign_id: "22222222-2222-4222-8222-222222222222",
  student_key: "nic:990001",
  full_name: "Test Student",
  email: "",
  alternate_emails: [],
  nic: "",
  nic_status: "valid",
  alternate_nics: [],
  mobile: "",
  mobile_norm: null,
  whatsapp: "",
  whatsapp_norm: null,
  date_of_birth: null,
  gender: "",
  district: "Kandy",
  school: "Example College",
  institute: "",
  address: "",
  lms_student_index: "",
  joined_date: "",
  shy_bucket: "1st",
  birth_year: 2007,
  enrollments: 3,
  live_sessions: 2,
  recordings_watched: 1,
  study_hours: 4,
  papers_written: 0,
  merged_count: 1,
  source_exam_year: "",
  assigned_to: null,
  assigned_at: null,
  check_status: "found",
  followup_notes: "",
  last_contacted_at: null,
  result_source: "doenets_paste",
  exam_index_number: "9900011",
  doe_name: "TEST STUDENT",
  stream: "Engineering Technology",
  ict_grade: "A",
  subjects: [{ name: "INFORMATION & COMMUNICATION TECHNOLOGY", grade: "A" }],
  general_english_grade: "C",
  common_general_test: "056",
  z_score: -0.3295,
  district_rank: null,
  island_rank: null,
  result_summary: "1A",
  raw_result_paste: "",
  result_verified: false,
  checked_by: null,
  checked_at: "2026-12-21T10:00:00Z",
  created_at: "2026-12-20T10:00:00Z",
  updated_at: "2026-12-21T10:00:00Z",
};

describe("getAlProgressSnapshot", () => {
  it("returns null for a link that isn't a uuid, without asking the database", async () => {
    const { client, rpc } = fakeClient(null);
    expect(await getAlProgressSnapshot(client, "not-a-link")).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("returns null when the link is unknown or off", async () => {
    const { client, rpc } = fakeClient(null);
    expect(await getAlProgressSnapshot(client, TOKEN)).toBeNull();
    expect(rpc).toHaveBeenCalledWith("al_progress_snapshot", { p_token: TOKEN });
  });

  it("maps the batch, team and students", async () => {
    const { client } = fakeClient({
      campaign: { id: studentRow.campaign_id, title: "2026 A/L Results", exam_year: 2026 },
      team: [
        { id: "33333333-3333-4333-8333-333333333333", full_name: "Editor Example", is_helper: false },
        { id: "44444444-4444-4444-8444-444444444444", full_name: "Helper Example", is_helper: true },
      ],
      students: [studentRow],
    });
    const snap = await getAlProgressSnapshot(client, TOKEN);
    expect(snap?.campaign).toEqual({ id: studentRow.campaign_id, title: "2026 A/L Results", examYear: 2026 });
    expect(snap?.team.map((m) => [m.fullName, m.isHelper])).toEqual([
      ["Editor Example", false],
      ["Helper Example", true],
    ]);
    expect(snap?.students).toHaveLength(1);
    expect(snap?.students[0]).toMatchObject({ fullName: "Test Student", nic: "", zScore: -0.3295, ictGrade: "A" });
  });

  it("fills fields the link doesn't send with empty values", async () => {
    const { client } = fakeClient({
      campaign: { id: "c", title: "T", exam_year: 2026 },
      team: [],
      students: [{ id: "s1", campaign_id: "c", full_name: "Test Student", check_status: "found", ict_grade: "B" }],
    });
    const st = (await getAlProgressSnapshot(client, TOKEN))!.students[0];
    expect(st).toMatchObject({ studentKey: "", nic: "", examIndexNumber: "", alternateEmails: [], subjects: [], ictGrade: "B" });
  });
});
