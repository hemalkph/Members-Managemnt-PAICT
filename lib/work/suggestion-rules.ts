// Ready to log: which finished work a member can log, built from records the app already has.
// Pure, so the browser and tests can use it. The loader is lib/work/suggestions.ts.

export type SuggestionKind = "paper" | "task" | "marking" | "video";

export type WorkSuggestion = {
  /** Stable per source: "paper:<task>", "task:<task>", "marking:<exam>", "video:<month folder>". */
  ref: string;
  /** Changes when the suggestion does, so a dismissed one comes back with new work. */
  version: string;
  kind: SuggestionKind;
  title: string;
  /** Where it comes from, in words: "Type set · done 12 Dec". */
  evidence: string;
  /** ISO time it was finished, when known. */
  doneAt: string | null;
  /** Filled in when it is known; the member can change it. Null: the member types it. */
  quantity: number | null;
  unit: string;
  rate: { label: string; price: number } | null;
  /** "inline": confirm here. "form": open the full form, where the rest is chosen. */
  confirm: "inline" | "form";
  href: string | null;
  taskId: string | null;
};

export type PaperSource = {
  taskId: string;
  title: string;
  stageLabel: string;
  completedAt: string | null;
  rate: { rateName: string; roleName: string; price: number } | null;
};

export type TaskSource = {
  id: string;
  title: string;
  completedAt: string | null;
  quantity: number | null;
  /** Part of a paper's flow: those come as paper suggestions, never as plain tasks. */
  paperStage: boolean;
  /** Already has a work entry. */
  logged: boolean;
  roleName: string | null;
  /** The pay rates of the task's role that the member holds. */
  rates: { id: string; name: string; unit: string; price: number }[];
};

export type MarkingSource = { examId: string; examName: string; left: number; noHall: number };
export type VideoSource = { monthId: string; monthName: string; waiting: number };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function buildSuggestions(input: {
  papers: PaperSource[];
  tasks: TaskSource[];
  marking: MarkingSource[];
  video: VideoSource | null;
  /** ref → the version the member dismissed. */
  dismissed: Map<string, string>;
  formatDay: (iso: string) => string;
}): WorkSuggestion[] {
  const done = (iso: string | null) => (iso ? ` · done ${input.formatDay(iso)}` : "");
  const out: WorkSuggestion[] = [];

  for (const p of input.papers) {
    out.push({
      ref: `paper:${p.taskId}`,
      version: p.completedAt ?? "-",
      kind: "paper",
      title: p.title,
      evidence: `${p.stageLabel}${done(p.completedAt)}`,
      doneAt: p.completedAt,
      quantity: null,
      unit: "pages",
      rate: p.rate && { label: `${p.rate.rateName} (${p.rate.roleName})`, price: p.rate.price },
      confirm: p.rate ? "inline" : "form",
      href: p.rate ? null : `/work/new?task=${p.taskId}`,
      taskId: p.taskId,
    });
  }

  for (const t of input.tasks) {
    if (t.paperStage || t.logged || !t.quantity || t.quantity < 1) continue;
    // One rate: it is the one. None or several: the member chooses in the full form, never a guess.
    const rate = t.rates.length === 1 ? t.rates[0] : null;
    out.push({
      ref: `task:${t.id}`,
      version: `${t.completedAt ?? "-"}|${t.quantity}`,
      kind: "task",
      title: t.title,
      evidence: `${t.roleName ?? "Task"}${done(t.completedAt)}`,
      doneAt: t.completedAt,
      quantity: t.quantity,
      unit: rate?.unit || "items",
      rate: rate && { label: `${rate.name}${t.roleName ? ` (${t.roleName})` : ""}`, price: rate.price },
      confirm: rate ? "inline" : "form",
      href: rate ? null : `/work/new?task=${t.id}`,
      taskId: t.id,
    });
  }

  for (const m of input.marking) {
    if (m.left < 1) continue;
    out.push({
      ref: `marking:${m.examId}`,
      version: String(m.left),
      kind: "marking",
      title: `${m.examName} marking`,
      evidence: `${plural(m.left, "paper")} marked on the Marks desk and not logged${
        m.noHall ? ` · ${m.noHall} without a centre` : ""
      }`,
      doneAt: null,
      quantity: m.left,
      unit: "papers",
      rate: null,
      confirm: "form",
      href: `/work/marking?exam=${m.examId}`,
      taskId: null,
    });
  }

  if (input.video && input.video.waiting > 0) {
    out.push({
      ref: `video:${input.video.monthId}`,
      version: String(input.video.waiting),
      kind: "video",
      title: `Edited videos in ${input.video.monthName}`,
      evidence: `${plural(input.video.waiting, "video")} in Drive that no one has logged`,
      doneAt: null,
      quantity: input.video.waiting,
      unit: "videos",
      rate: null,
      // You pick your own videos: someone else may have edited some of them.
      confirm: "form",
      href: "/work/new",
      taskId: null,
    });
  }

  return out.filter((s) => input.dismissed.get(s.ref) !== s.version);
}
