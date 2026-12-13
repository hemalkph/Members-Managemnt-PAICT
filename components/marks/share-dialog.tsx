"use client";

import { useState } from "react";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { StepSheet } from "@/components/class-desk/step-sheet";
import type { Bulk } from "@/components/marks/bulk";
import { MemberLine } from "@/components/marks/member-line";
import { centreOptions, plural, shortPart } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { PillSwitcher } from "@/components/rare-ui/pill-switcher";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { shareAction } from "@/lib/actions/marks";
import type { Centre } from "@/lib/marks/details-queries";
import { freeStudents, markersFor, splitCounts, teamProgress } from "@/lib/marks/team";
import type { TeamMember } from "@/lib/marks/types";

const BOTH = "both";
const list = (n: number[]) => (n.length > 1 ? `${n.slice(0, -1).join(", ")} and ${n.at(-1)}` : String(n[0] ?? 0));

/** Splits the papers nobody has between some markers, in Student ID order like the pile on the table. */
export function ShareDialog({
  desk,
  bulk,
  team,
  centres,
  today,
  onHalls,
  onClose,
}: {
  desk: Desk;
  bulk: Bulk;
  team: TeamMember[];
  centres: Centre[];
  today: string;
  onHalls: () => void;
  onClose: () => void;
}) {
  const { config, rows } = desk;
  const [part, setPart] = useState(BOTH);
  const [centreId, setCentreId] = useState<string | null>(null);
  const [chosen, setUsers] = useState<string[]>([]);
  const [mode, setMode] = useState<"even" | "custom">("even");
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const partIds = part === BOTH ? config.parts.map((p) => p.id) : [part];
  const freeIds = new Set(freeStudents(rows, partIds, centreId));
  const free = freeIds.size;
  const markers = markersFor(team, rows.filter((r) => freeIds.has(r.student.id)));
  // Another hall can have other markers, so someone chosen before may not be one of them now.
  const users = chosen.filter((id) => markers.some((m) => m.id === id));
  const inHall = rows.filter((r) => !centreId || r.centreId === centreId).length;
  const typed = users.map((id) => Number(custom[id] || 0));
  const wrong = mode === "custom" && typed.some((n) => !Number.isInteger(n) || n < 0);
  const counts = splitCounts(free, users.length, mode === "custom" ? typed : undefined);
  const given = counts.reduce((a, b) => a + b, 0);
  const progress = teamProgress(rows, config.parts);
  const load = (id: string) => progress.filter((p) => p.userId === id).reduce((n, p) => n + p.given - p.done, 0);
  const elsewhere = team.filter((m) => m.canEdit).length - markers.length;
  const without = team.filter((m) => m.markingRole && !m.canEdit);
  const unit = part === BOTH && config.parts.length > 1 ? "students" : "papers";

  const share = async () => {
    setError(null);
    const res = await shareAction({ examId: desk.examId, parts: partIds, users, centreId, counts: mode === "custom" ? typed : null }).catch(() => ({
      ok: false as const,
      error: "There is no connection. Try again.",
    }));
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    await desk.refresh();
    const out = res.data ?? [];
    bulk.undoShare(`Shared out between ${plural(out.length, "person", "people")}`, partIds, out);
    onClose();
    return true;
  };

  return (
    <StepSheet open onOpenChange={(open) => !open && onClose()} title="Share out papers" description="Split the papers nobody has between markers" className="sm:max-w-lg">
      <div className="grid max-h-[75dvh] gap-4 overflow-y-auto p-1">
        <div className="flex flex-wrap items-center gap-2">
          {config.parts.length > 1 && (
            <RubberSegment
              label="Papers to share"
              value={part}
              onChange={setPart}
              options={[...config.parts.map((p) => ({ value: p.id, label: shortPart(p) })), { value: BOTH, label: config.parts.length === 2 ? "Both" : "Every paper" }]}
            />
          )}
          <PillSwitcher label="Hall" options={centreOptions(centres, centreId, "All halls")} value={centreId ?? ""} onChange={(v) => setCentreId(v || null)} className="h-11 md:h-9" />
        </div>
        <p className="text-sm">
          {plural(free, "student")} to share out
          {inHall > free && <span className="text-muted-foreground">, {inHall - free} left out because a paper is already given or marked</span>}
        </p>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-medium">Markers</h3>
          <RubberSegment
            label="How to split"
            value={mode}
            onChange={setMode}
            options={[
              { value: "even", label: "Even" },
              { value: "custom", label: "Own numbers" },
            ]}
          />
        </div>
        <ul className="bg-card grid max-h-72 overflow-y-auto rounded-xl border p-1">
          {markers.map((m) => {
            const on = users.includes(m.id);
            const place = users.indexOf(m.id);
            return (
              <li key={m.id} className="flex items-center gap-3 rounded-lg pr-2">
                <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 px-3">
                  <Checkbox checked={on} onCheckedChange={() => setUsers((old) => (old.includes(m.id) ? old.filter((u) => u !== m.id) : [...old, m.id]))} />
                  <MemberLine member={m} today={today} detail={`${load(m.id)} waiting`} />
                </label>
                {on &&
                  (mode === "custom" ? (
                    <Input
                      inputMode="numeric"
                      aria-label={`How many for ${m.fullName}`}
                      value={custom[m.id] ?? ""}
                      placeholder="0"
                      onChange={(e) => setCustom({ ...custom, [m.id]: e.target.value })}
                      className="h-11 w-18 text-right font-mono text-base tabular-nums md:h-9 md:text-sm"
                    />
                  ) : (
                    <span className="px-2 font-mono text-sm tabular-nums">{counts[place]}</span>
                  ))}
              </li>
            );
          })}
        </ul>
        {(elsewhere > 0 || without.length > 0) && (
          <p className="text-muted-foreground text-xs">
            {elsewhere > 0 &&
              (centreId
                ? `${plural(elsewhere, "marker")} of other halls ${elsewhere === 1 ? "is" : "are"} not shown. `
                : `${plural(elsewhere, "marker")} ${elsewhere === 1 ? "does" : "do"} not mark every hall. Choose one hall to see ${elsewhere === 1 ? "them" : "its markers"}. `)}
            {without.length > 0 && `${without.map((m) => m.fullName).join(", ")} ${without.length === 1 ? "has" : "have"} no hall yet. `}
            <button type="button" onClick={onHalls} className="underline underline-offset-4">
              Markers and halls
            </button>
          </p>
        )}
        <p className="text-sm" aria-live="polite">
          {wrong
            ? "Type whole numbers"
            : given > free
              ? `That is ${given - free} more than there are`
              : users.length && given
                ? `${list(counts)} ${unit}, in Student ID order${given < free ? `, ${free - given} left over` : ""}`
                : "Choose who marks"}
        </p>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <StatefulButton onClick={share} disabled={!users.length || !given || given > free || wrong} doneLabel="Shared out">
            Share out
          </StatefulButton>
        </div>
      </div>
    </StepSheet>
  );
}
