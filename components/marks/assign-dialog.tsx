"use client";

import { useState } from "react";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { MemberLine } from "@/components/marks/member-line";
import { plural, shortPart } from "@/components/marks/parts";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { Bulk } from "@/components/marks/bulk";
import { markersFor, teamProgress } from "@/lib/marks/team";
import { entryOf, type Part, type SheetRow, type TeamMember } from "@/lib/marks/types";

const BOTH = "both";
const NOBODY = "";

/** Give the waiting papers of some students to one marker, or take them back. */
export function AssignDialog({
  bulk,
  rows,
  targets,
  parts,
  team,
  today,
  owner,
  onClose,
}: {
  bulk: Bulk;
  rows: SheetRow[];
  targets: SheetRow[];
  parts: Part[];
  team: TeamMember[];
  today: string;
  /** Move only the papers of this person. */
  owner?: string;
  onClose: (given: boolean) => void;
}) {
  const [part, setPart] = useState(BOTH);
  const [userId, setUserId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const partIds = part === BOTH ? parts.map((p) => p.id) : [part];
  const papers = targets.reduce((n, r) => n + partIds.filter((p) => entryOf(r, p).status === "waiting" && (!owner || entryOf(r, p).assignedTo === owner)).length, 0);
  const markers = markersFor(team, targets);
  const progress = teamProgress(rows, parts);
  const load = (id: string) => progress.filter((p) => p.userId === id).reduce((n, p) => n + p.given - p.done, 0);

  const give = async () => {
    setBusy(true);
    const ok = await bulk.giveTo(targets, partIds, userId || null, team.find((m) => m.id === userId)?.fullName ?? "", owner);
    setBusy(false);
    if (ok) onClose(true);
  };
  const option = (id: string, body: React.ReactNode) => (
    <label
      key={id}
      className="hover:bg-muted/50 has-checked:bg-primary/5 has-focus-visible:ring-ring/50 flex min-h-13 cursor-pointer items-center gap-3 rounded-lg px-3 has-focus-visible:ring-[3px]"
    >
      <input type="radio" name="marker" checked={userId === id} onChange={() => setUserId(id)} className="accent-primary size-4 outline-none" />
      {body}
    </label>
  );

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose(false)}
      title={targets.length === 1 ? `Give the papers of ${targets[0].student.name}` : `Give the papers of ${plural(targets.length, "student")}`}
      description="Choose who marks these papers"
    >
      <div className="grid gap-4">
        {parts.length > 1 && (
          <RubberSegment
            label="Papers to give"
            value={part}
            onChange={setPart}
            options={[...parts.map((p) => ({ value: p.id, label: shortPart(p) })), { value: BOTH, label: parts.length === 2 ? "Both" : "Every paper" }]}
          />
        )}
        <div role="radiogroup" aria-label="Marker" className="-mx-1 grid max-h-80 overflow-y-auto p-1">
          {markers.map((m) => option(m.id, <MemberLine member={m} today={today} detail={`${load(m.id)} waiting`} />))}
          {option(NOBODY, <span className="text-sm">Nobody, take them back</span>)}
        </div>
        <p className="text-muted-foreground text-sm">
          {plural(papers, "waiting paper")}. Marked papers stay as they are.
          {markers.length < team.filter((m) => m.canEdit).length && " Only people who mark in the halls of these students show here."}
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => onClose(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={userId === null || !papers || busy} onClick={() => void give()}>
            {busy && <Spinner />} {userId === NOBODY ? "Take back" : "Give"}
          </Button>
        </div>
      </div>
    </StepSheet>
  );
}
