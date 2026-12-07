import { GradeTile } from "@/components/al-results/grade-tile";
import { isIctSubjectName, type AlSubjectGrade } from "@/lib/al-results/types";

/** The student's result laid out like the official sheet. Display only. */
export function ResultSlip({
  indexNumber,
  stream,
  ictGrade,
  subjects,
  generalEnglishGrade,
  commonGeneralTest,
  zScore,
  districtRank,
  islandRank,
}: {
  indexNumber: string;
  stream: string;
  ictGrade: string;
  subjects: AlSubjectGrade[];
  generalEnglishGrade: string;
  commonGeneralTest: string;
  zScore: string;
  districtRank: string;
  islandRank: string;
}) {
  const rows = subjects.filter((s) => s.name.trim() && s.grade);
  const hasIctRow = rows.some((s) => isIctSubjectName(s.name));
  if (ictGrade && !hasIctRow) rows.unshift({ name: "Information & Communication Technology", grade: ictGrade });

  const hasResult = Boolean(
    indexNumber || stream || rows.length || generalEnglishGrade || commonGeneralTest || zScore || districtRank || islandRank,
  );
  if (!hasResult) return <p className="text-muted-foreground text-sm">No result yet</p>;

  const figures = [
    ["Z-score", zScore],
    ["District rank", districtRank],
    ["Island rank", islandRank],
  ].filter(([, v]) => v);

  return (
    <div className="bg-muted/40 rounded-xl border p-4">
      <div className="text-muted-foreground flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs">
        <span>{stream || "Stream not set"}</span>
        {indexNumber && <span className="font-mono tabular-nums">Index {indexNumber}</span>}
      </div>

      {rows.length > 0 && (
        <ul className="mt-3 space-y-2">
          {rows.map((s, i) => (
            <li key={`${s.name}-${i}`} className="flex items-center justify-between gap-3 text-sm">
              <span className="truncate">{s.name}</span>
              <GradeTile grade={s.grade} size="md" label={`${s.name} ${s.grade}`} />
            </li>
          ))}
        </ul>
      )}

      {(generalEnglishGrade || commonGeneralTest) && (
        <div className="text-muted-foreground mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-xs">
          {generalEnglishGrade && (
            <span className="inline-flex items-center gap-2">
              General English <GradeTile grade={generalEnglishGrade} />
            </span>
          )}
          {commonGeneralTest && <span className="font-mono tabular-nums">CGT {commonGeneralTest}</span>}
        </div>
      )}

      {figures.length > 0 && (
        <dl className="mt-3 grid grid-cols-3 gap-3 border-t pt-3">
          {figures.map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted-foreground text-xs">{label}</dt>
              <dd className="font-mono text-base tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
