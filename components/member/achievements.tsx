import Link from "next/link";
import { ProgressRing } from "@/components/fx/ring";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate } from "@/lib/core/format";
import type { Milestone } from "@/lib/work/achievements";

/** Personal milestones with the work behind them. Only the member sees these. */
export function Achievements({ milestones }: { milestones: Milestone[] }) {
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>Milestones</CardTitle>
        <CardDescription>
          Only you see these. They don&apos;t rank you against anyone, change your pay or count leave against you.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-3">
        {milestones.map((m) => (
          <div key={m.key} className="space-y-3 rounded-xl border p-4">
            <div className="flex items-center gap-3">
              <ProgressRing value={m.progress / m.target} size={52} stroke={5}>
                <span className="text-xs font-medium tabular-nums">
                  {m.progress}/{m.target}
                </span>
              </ProgressRing>
              <div className="min-w-0">
                <p className="text-sm font-medium">{m.title}</p>
                <p className="text-muted-foreground text-xs">
                  {m.state === "reached"
                    ? `Reached ${formatDate(m.reachedAt)}`
                    : m.state === "pending"
                      ? "Not enough history yet"
                      : `${m.target - m.progress} to go`}
                </p>
              </div>
            </div>
            <p className="text-muted-foreground text-xs">{m.rule}</p>
            {m.evidence.length > 0 && (
              <ul className="space-y-1">
                {m.evidence.map((e) => (
                  <li key={e.id} className="flex items-baseline justify-between gap-2 text-xs">
                    <Link href={e.href} className="truncate hover:underline">
                      {e.label}
                    </Link>
                    <span className="text-muted-foreground shrink-0 tabular-nums">{formatDate(e.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
