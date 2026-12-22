import { passedAll, passLevel, type InsightGroup } from "@/lib/al-results/insights";
import { count, Empty, Legend, PASS_SWATCHES, StackedRows, students as studentsText, type ShowStudents } from "./parts";

export const PASS_HINT = "A pass is A, B, C or S. The figure on the right is how many sat the exam";

/** How many subjects each group passed. Students absent for all three are left out and counted under the bars. */
export function PassRows({ groups, onShow }: { groups: InsightGroup[]; onShow: ShowStudents }) {
  const everyone = groups.flatMap((g) => g.students);
  const absent = everyone.filter((s) => passLevel(s) === "absent").length;
  const unknown = everyone.filter((s) => passLevel(s) === null).length;
  const rows = groups.map((g) => ({ ...g, sat: passedAll(g.students).n })).filter((g) => g.sat > 0);
  const left = [
    absent > 0 && `${studentsText(absent)} absent for all three`,
    unknown > 0 && `${studentsText(unknown)} without three grades saved`,
  ].filter(Boolean);
  return (
    <>
      {rows.length === 0 ? (
        <Empty>Nobody here has three grades saved yet</Empty>
      ) : (
        <>
          <Legend items={PASS_SWATCHES} />
          <StackedRows
            scale="share"
            swatches={PASS_SWATCHES}
            onShow={onShow}
            rows={rows.map((g) => ({
              key: g.key,
              label: g.label,
              parts: Object.fromEntries(PASS_SWATCHES.map((p) => [p.key, g.students.filter((s) => passLevel(s) === p.key)])),
              figure: count(g.sat),
            }))}
          />
        </>
      )}
      {left.length > 0 && <p className="text-muted-foreground text-xs">Left out: {left.join(", ")}</p>}
    </>
  );
}
