// Comparing student names. Lists, marks files and handwriting spell them differently.

/**
 * A name as it is compared: plain small letters and Sinhala, single spaces.
 * The database has the same rule in mark_name_key(); change both together.
 */
export function nameKey(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z඀-෿]+/g, " ")
    .trim();
}

/** The students with exactly this name, whatever the capitals, spaces and dots. */
export function sameName<T extends { name: string }>(name: string, students: T[]): T[] {
  const key = nameKey(name);
  return key ? students.filter((s) => nameKey(s.name) === key) : [];
}

/** Letters the two share in common blocks: the longest block, then the same on each side of it. */
function sharedLetters(a: string, b: string): number {
  if (!a || !b) return 0;
  let best = 0;
  let endA = 0;
  let endB = 0;
  let prev = new Uint8Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    const row = new Uint8Array(b.length + 1);
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] !== b[j - 1]) continue;
      row[j] = prev[j - 1] + 1;
      if (row[j] > best) [best, endA, endB] = [row[j], i, j];
    }
    prev = row;
  }
  if (best === 0) return 0;
  return (
    best + sharedLetters(a.slice(0, endA - best), b.slice(0, endB - best)) + sharedLetters(a.slice(endA), b.slice(endB))
  );
}

/** 0 (nothing shared) to 1 (the same). */
export function nameRatio(a: string, b: string): number {
  return a && b ? (2 * sharedLetters(a, b)) / (a.length + b.length) : 0;
}

/** How close two name keys are, 0 to 1, also when the words are in another order. */
export function nameScore(a: string, b: string): number {
  if (!a || !b) return 0;
  const others = b.split(" ");
  const words = a.split(" ").map((w) => Math.max(...others.map((v) => nameRatio(w, v))));
  return Math.max(nameRatio(a, b), (0.95 * words.reduce((x, y) => x + y, 0)) / words.length);
}
