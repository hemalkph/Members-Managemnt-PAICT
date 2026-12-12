// Finds the student while the paper is in hand, in memory, so typing never waits for the network.

import { nameKey } from "@/lib/marks/names";
import type { StudentLite } from "@/lib/marks/types";

/** The key has a space in front, so " per" finds words that start with "per". */
export type SearchIndex = { student: StudentLite; key: string }[];

export function buildIndex(students: StudentLite[]): SearchIndex {
  return students.map((student) => ({ student, key: ` ${nameKey(student.name)}` })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** Best first: the exact ID, its last digits, its first digits, words that start like this, words that contain it. */
export function searchStudents(index: SearchIndex, q: string, limit = 8): StudentLite[] {
  const no = q.trim().toUpperCase();
  const words = nameKey(q).split(" ").filter(Boolean);
  if (!no) return [];
  const found: StudentLite[][] = [[], [], [], [], []];
  for (const { student, key } of index) {
    const place =
      student.no === no
        ? 0
        : student.no?.endsWith(no)
          ? 1
          : student.no?.startsWith(no)
            ? 2
            : !words.length
              ? -1
              : words.every((w) => key.includes(` ${w}`))
                ? 3
                : words.every((w) => key.includes(w))
                  ? 4
                  : -1;
    if (place >= 0 && found[place].length < limit) found[place].push(student);
  }
  return found.flat().slice(0, limit);
}
