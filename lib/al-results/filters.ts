// Filtering and sorting for the A/L Results students table. Pure, so the workspace can
// run it on a deferred copy of the filters and typing in search never waits for the table.

import {
  isResultRecorded,
  SHY_META,
  type AlCheckStatus,
  type AlNicStatus,
  type AlShyBucket,
  type AlStudent,
} from "@/lib/al-results/types";

export type AlStudentFilters = {
  search: string;
  shy: AlShyBucket | "all";
  status: AlCheckStatus | "all" | "recorded";
  /** "all" | "mine" | "unassigned" | a member id */
  assignee: string;
  nic: AlNicStatus | "all" | "needs_fix";
  /** "all" or a grade */
  ict: string;
  district: string;
  institute: string;
  mergedOnly: boolean;
};

export const DEFAULT_AL_FILTERS: AlStudentFilters = {
  search: "",
  shy: "all",
  status: "all",
  assignee: "all",
  nic: "all",
  ict: "all",
  district: "all",
  institute: "all",
  mergedOnly: false,
};

export type AlSortField = "name" | "shy" | "district" | "activity" | "status" | "ict" | "zscore" | "island";

export function filterAlStudents(students: AlStudent[], f: AlStudentFilters, currentUserId: string): AlStudent[] {
  const q = f.search.trim().toLowerCase();
  return students.filter((s) => {
    if (f.shy !== "all" && s.shyBucket !== f.shy) return false;
    if (f.status === "recorded" && !isResultRecorded(s)) return false;
    if (f.status !== "all" && f.status !== "recorded" && s.checkStatus !== f.status) return false;
    if (f.assignee === "mine" && s.assignedTo !== currentUserId) return false;
    if (f.assignee === "unassigned" && s.assignedTo !== null) return false;
    if (f.assignee !== "all" && f.assignee !== "mine" && f.assignee !== "unassigned" && s.assignedTo !== f.assignee) {
      return false;
    }
    if (f.nic === "needs_fix" && s.nicStatus === "valid") return false;
    if (f.nic !== "all" && f.nic !== "needs_fix" && s.nicStatus !== f.nic) return false;
    if (f.ict !== "all" && s.ictGrade !== f.ict) return false;
    if (f.district !== "all" && s.district !== f.district) return false;
    if (f.institute !== "all" && s.institute !== f.institute) return false;
    if (f.mergedOnly && s.mergedCount <= 1) return false;

    if (q) {
      const hay = [
        s.fullName,
        s.doeName,
        s.nic,
        s.examIndexNumber,
        s.mobile,
        s.whatsapp,
        s.email,
        s.school,
        s.district,
        s.institute,
        s.stream,
        s.lmsStudentIndex,
        ...s.alternateEmails,
        ...s.alternateNics,
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

const GRADE_SCORE: Record<string, number> = { A: 6, B: 5, C: 4, S: 3, F: 2, AB: 1 };
const activityScore = (s: AlStudent) =>
  s.enrollments * 1e6 + s.liveSessions * 1e4 + s.recordingsWatched * 10 + s.studyHours;

/** A sorted copy; ties fall back to the name. */
export function sortAlStudents(list: AlStudent[], field: AlSortField, dir: 1 | -1): AlStudent[] {
  return [...list].sort((a, b) => {
    let cmp = 0;
    switch (field) {
      case "name":
        cmp = a.fullName.localeCompare(b.fullName);
        break;
      case "shy":
        cmp = SHY_META[a.shyBucket].order - SHY_META[b.shyBucket].order;
        break;
      case "district":
        cmp = a.district.localeCompare(b.district);
        break;
      case "activity":
        cmp = activityScore(a) - activityScore(b);
        break;
      case "status":
        cmp = a.checkStatus.localeCompare(b.checkStatus);
        break;
      case "ict":
        cmp = (GRADE_SCORE[a.ictGrade] ?? 0) - (GRADE_SCORE[b.ictGrade] ?? 0);
        break;
      case "zscore":
        cmp = (a.zScore ?? -99) - (b.zScore ?? -99);
        break;
      case "island":
        cmp = (a.islandRank ?? 9999999) - (b.islandRank ?? 9999999);
        break;
    }
    if (cmp !== 0) return cmp * dir;
    return a.fullName.localeCompare(b.fullName);
  });
}

/** How many of the filters kept inside "More filters" are set. */
export function moreFiltersCount(f: AlStudentFilters): number {
  return [
    f.shy !== "all",
    f.nic !== "all",
    f.ict !== "all",
    f.district !== "all",
    f.institute !== "all",
    f.mergedOnly,
  ].filter(Boolean).length;
}

export function hasActiveFilters(f: AlStudentFilters): boolean {
  return Boolean(f.search.trim()) || f.status !== "all" || f.assignee !== "all" || moreFiltersCount(f) > 0;
}
