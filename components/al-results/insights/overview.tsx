"use client";

import { InsightCards } from "@/components/beautiful-ui/insight-cards";
import { FigureStrip } from "@/components/fx/figure-strip";
import { bestRanked, byStream, insightFindings, passedAll, SMALL_GROUP, zSummary } from "@/lib/al-results/insights";
import type { AlStudent } from "@/lib/al-results/types";
import { ChartCard, count, students as studentsText, type ShowStudents } from "./parts";
import { PASS_HINT, PassRows } from "./pass-rows";
import { ZChart } from "./z-chart";

const from = (n: number, one: "score" | "rank") =>
  `${n > 0 && n < SMALL_GROUP ? "Only" : "From"} ${count(n)} ${n === 1 ? one : `${one}s`}`;

export function Overview({ students, onShow }: { students: AlStudent[]; onShow: ShowStudents }) {
  const z = zSummary(students);
  const [best] = bestRanked(students, "islandRank", 1);
  const ranked = students.filter((s) => s.districtRank !== null);
  const top100 = ranked.filter((s) => s.districtRank! <= 100).length;
  const pass = passedAll(students);
  const findings = insightFindings(students);

  return (
    <>
      <FigureStrip
        items={[
          { label: "Middle Z-score", value: z && z.n >= SMALL_GROUP ? z.mid.toFixed(2) : "–", accent: true, note: from(z?.n ?? 0, "score") },
          { label: "Best island rank", value: best ? count(best.islandRank!) : "–", note: best ? best.stream || "Stream not given" : "No ranks yet" },
          { label: "In a district top 100", value: count(top100), note: from(ranked.length, "rank") },
          { label: "Passed all three", value: pass.n >= SMALL_GROUP ? `${pass.pct}%` : count(pass.passed), note: `${count(pass.passed)} of ${count(pass.n)}` },
        ]}
      />
      {findings.length > 0 && (
        <InsightCards
          label="What stands out"
          items={findings.map((f) => ({ text: f.text, base: f.base, onSelect: () => onShow(f.title, f.students) }))}
        />
      )}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ZSpread students={students} onShow={onShow} />
        <ChartCard title="Subjects passed in each stream" description={PASS_HINT}>
          <PassRows groups={byStream(students)} onShow={onShow} />
        </ChartCard>
      </div>
    </>
  );
}

export function ZSpread({ students, onShow }: { students: AlStudent[]; onShow: ShowStudents }) {
  const missing = students.filter((s) => s.zScore === null).length;
  return (
    <ChartCard
      title="How Z-scores are spread"
      description="Students in each step of 0.25. Open a bar to see who they are"
      note={missing > 0 && `${studentsText(missing)} left out: no Z-score on their result`}
    >
      <ZChart students={students} onShow={onShow} />
    </ChartCard>
  );
}
