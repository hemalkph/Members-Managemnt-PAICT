// Suggested assignees with their reasons. The coordinator always chooses: nothing
// here assigns anyone.

export type Candidate = {
  id: string;
  name: string;
  active: boolean;
  hasRole: boolean;
  /** Open tasks and duties due in or just after the window. */
  dueWork: number;
  /** A published duty overlapping the window. */
  clash: boolean;
  /** A day off or approved leave in the window. Never the reason. */
  away: boolean;
  /** Finished samples of a comparable stage, and their median hours. */
  samples: number;
  medianHours: number | null;
};

export type Suggestion = {
  id: string;
  name: string;
  /** available first, then away (a warning), then clash (can't be published). */
  level: "available" | "away" | "clash";
  dueWork: number;
  reasons: string[];
};

const MIN_SAMPLES = 3;
const LEVEL_ORDER = { available: 0, away: 1, clash: 2 } as const;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function rankCandidates(input: Candidate[]): Suggestion[] {
  const eligible = input.filter((c) => c.active && c.hasRole);
  const level = (c: Candidate): Suggestion["level"] => (c.clash ? "clash" : c.away ? "away" : "available");

  // Ties on level and due work are ordered by past speed only when everyone tied has enough history.
  const ties = new Map<string, Candidate[]>();
  for (const c of eligible) {
    const key = `${level(c)}:${c.dueWork}`;
    ties.set(key, [...(ties.get(key) ?? []), c]);
  }
  const bySpeed = new Map<string, boolean>();
  for (const [key, group] of ties) {
    bySpeed.set(key, group.length > 1 && group.every((c) => c.samples >= MIN_SAMPLES && c.medianHours !== null));
  }

  return [...eligible]
    .sort((a, b) => {
      const la = LEVEL_ORDER[level(a)];
      const lb = LEVEL_ORDER[level(b)];
      if (la !== lb) return la - lb;
      if (a.dueWork !== b.dueWork) return a.dueWork - b.dueWork;
      if (bySpeed.get(`${level(a)}:${a.dueWork}`)) {
        const d = (a.medianHours ?? 0) - (b.medianHours ?? 0);
        if (d !== 0) return d;
      }
      return a.id.localeCompare(b.id);
    })
    .map((c) => {
      const reasons = [
        c.clash ? "On another duty then" : c.away ? "Away then" : "Free then",
        c.dueWork === 0 ? "Nothing else due" : plural(c.dueWork, "thing due", "things due"),
        c.samples >= MIN_SAMPLES && c.medianHours !== null
          ? `Usually ${c.medianHours} h for this stage (${c.samples} done)`
          : c.samples > 0
            ? "Too little history to compare"
            : null,
      ].filter((r): r is string => r !== null);
      return { id: c.id, name: c.name, level: level(c), dueWork: c.dueWork, reasons };
    });
}
