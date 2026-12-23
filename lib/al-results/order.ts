// The orders students are listed in, shared by the exports, the insights and the calling list.

import type { AlStudent } from "@/lib/al-results/types";

export const byName = (a: AlStudent, b: AlStudent) => a.fullName.localeCompare(b.fullName) || a.id.localeCompare(b.id);
export const byIsland = (a: AlStudent, b: AlStudent) => (a.islandRank ?? Infinity) - (b.islandRank ?? Infinity);
export const byDistrictRank = (a: AlStudent, b: AlStudent) => (a.districtRank ?? Infinity) - (b.districtRank ?? Infinity);

/** Highest Z-score first and none last, then the better island rank, then name, so every export has one order. */
export function byZ(a: AlStudent, b: AlStudent): number {
  return (b.zScore ?? -Infinity) - (a.zScore ?? -Infinity) || byIsland(a, b) || byName(a, b);
}
