import { PART_LABEL, type PaperPart } from "@/lib/papers";

/** The marking-scheme files a paper can have, in the order they are shown. */
export const SCHEME_FILES = [
  { stage: "scheme", label: "Sinhala" },
  { stage: "scheme_rewrite", label: "Sinhala – clear copy" },
  { stage: "scheme_en", label: "English" },
] as const;

const ORDER: Record<PaperPart, number> = { mcq: 0, essay: 1, full: 2 };

/**
 * One group per paper that has a scheme, named by its part. A new MCQ + SE & Essay
 * pair keeps one scheme, on the SE & Essay paper, for both parts. Older papers kept
 * a scheme on each part. A lone paper needs no part name (title null).
 */
export function schemeGroups<F>(papers: { id: string; part: PaperPart; files: Partial<Record<string, F>> }[]) {
  const sorted = [...papers].sort((a, b) => ORDER[a.part] - ORDER[b.part]);
  const withScheme = sorted.filter((p) => SCHEME_FILES.some((s) => p.files[s.stage]));
  return withScheme.map((p) => ({
    key: p.id,
    title:
      papers.length === 1
        ? null
        : withScheme.length === 1 && p.part === "essay"
          ? sorted.map((x) => PART_LABEL[x.part]).join(" + ")
          : PART_LABEL[p.part],
    files: SCHEME_FILES.filter((s) => p.files[s.stage]).map((s) => ({
      stage: s.stage,
      label: s.label,
      file: p.files[s.stage]!,
    })),
  }));
}
