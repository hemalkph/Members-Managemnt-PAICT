"use client";

import { useMemo, useState } from "react";
import { UsersIcon } from "lucide-react";
import { RelativeTime } from "@/components/21st/relative-time";
import { TaskRows } from "@/components/beautiful-ui/task-rows";
import { Inspector } from "@/components/class-desk/inspector";
import { EmptyState } from "@/components/empty-state";
import { CircularProgress } from "@/components/magicui/circular-progress";
import { AssignDialog } from "@/components/marks/assign-dialog";
import type { Bulk } from "@/components/marks/bulk";
import { MemberAvatar, MemberLine } from "@/components/marks/member-line";
import { PaperCount } from "@/components/marks/paper-count";
import { entryText, hallNames, plural, shortPart } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { Button } from "@/components/ui/button";
import type { Centre } from "@/lib/marks/details-queries";
import { teamProgress } from "@/lib/marks/team";
import { entryOf, type TeamMember } from "@/lib/marks/types";

export function TeamView({
  desk,
  bulk,
  team,
  centres,
  today,
  onShare,
  onAdd,
}: {
  desk: Desk;
  bulk: Bulk;
  team: TeamMember[];
  centres: Centre[];
  today: string;
  onShare: () => void;
  onAdd: () => void;
}) {
  const { config, rows, me } = desk;
  const [openId, setOpenId] = useState<string | null>(null);
  const [giving, setGiving] = useState(false);
  const progress = useMemo(() => teamProgress(rows, config.parts), [rows, config.parts]);
  const of = (userId: string | null) => config.parts.map((p) => progress.find((x) => x.userId === userId && x.partId === p.id));
  const sum = (userId: string, key: "given" | "done") => of(userId).reduce((n, p) => n + (p?.[key] ?? 0), 0);
  const busy = team.filter((m) => sum(m.id, "given") > 0).sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id));
  const free = of(null).reduce((n, p) => n + (p?.given ?? 0), 0);
  const member = team.find((m) => m.id === openId) ?? null;
  const papers = member ? rows.filter((r) => config.parts.some((p) => entryOf(r, p.id).assignedTo === member.id)) : [];
  const waiting = member
    ? papers.filter((r) => config.parts.some((p) => entryOf(r, p.id).assignedTo === member.id && entryOf(r, p.id).status === "waiting"))
    : [];

  if (!rows.length) {
    return (
      <EmptyState
        icon={UsersIcon}
        title="There are no papers to share yet"
        description={me.operator ? "Add the students who sit this exam, then share their papers between the markers" : "An Operator adds the students first"}
        action={me.operator && desk.open && <Button onClick={onAdd}>Add students</Button>}
      />
    );
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="grid gap-4">
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            {busy.length > 0 && (
              <div aria-hidden className="flex -space-x-2">
                {busy.slice(0, 8).map((m) => (
                  <span key={m.id} title={m.fullName} className="ring-background rounded-full ring-2">
                    <MemberAvatar member={m} />
                  </span>
                ))}
              </div>
            )}
            <p className="text-sm">
              {busy.length ? `${plural(busy.length, "person", "people")} marking` : "Nobody has papers yet"}
              {free > 0 && <span className="text-muted-foreground">, {plural(free, "paper")} given to nobody</span>}
            </p>
          </div>
          {me.operator && desk.open && (
            <Button type="button" onClick={onShare} disabled={!free} className="h-11 md:h-9">
              Share out papers
            </Button>
          )}
        </div>
        {busy.length > 0 && (
          <TaskRows
            label="Markers"
            rows={busy.map((m) => {
              const parts = of(m.id);
              const last = parts.flatMap((p) => p?.lastAt ?? []).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
              const given = sum(m.id, "given");
              const done = sum(m.id, "done");
              return {
                key: m.id,
                onSelect: () => setOpenId(m.id),
                main: <MemberLine member={m} today={today} detail={hallNames(m, centres)} />,
                side: (
                  <span className="flex items-center gap-4 text-xs max-sm:w-full max-sm:justify-end">
                    <span className="text-muted-foreground hidden w-28 text-right lg:block">{last && <RelativeTime at={last} />}</span>
                    {config.parts.map((p, i) => (
                      <span key={p.id} className="min-w-14 text-right">
                        <span className="text-muted-foreground block">{shortPart(p)}</span>
                        <span className="font-mono tabular-nums">
                          {parts[i]?.done ?? 0} / {parts[i]?.given ?? 0}
                        </span>
                      </span>
                    ))}
                    <CircularProgress value={given ? done / given : 0} label={`${done} of ${given} done`} />
                  </span>
                ),
              };
            })}
          />
        )}
      </div>
      <div className="grid gap-6">
        {member && (
          <Inspector
            open
            onOpenChange={(open) => !open && setOpenId(null)}
            contentKey={member.id}
            title={member.fullName}
            description={`${plural(sum(member.id, "given"), "paper")} given, ${sum(member.id, "done")} done`}
            footer={
              me.operator &&
              desk.open &&
              waiting.length > 0 && (
                <Button type="button" variant="outline" className="w-full" onClick={() => setGiving(true)}>
                  Give the waiting papers to someone else
                </Button>
              )
            }
          >
            <ul className="grid gap-3 text-sm">
              {papers.map((r) => (
                <li key={r.student.id} className="grid gap-0.5">
                  <span className="flex justify-between gap-3">
                    <span className="truncate">{r.student.name}</span>
                    <span className="text-muted-foreground shrink-0 font-mono text-xs">{r.student.no}</span>
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {config.parts
                      .filter((p) => entryOf(r, p.id).assignedTo === member.id)
                      .map((p) => `${shortPart(p)} ${entryText(entryOf(r, p.id))}`)
                      .join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </Inspector>
        )}
        <PaperCount desk={desk} centres={centres} />
      </div>
      {giving && member && (
        <AssignDialog
          bulk={bulk}
          rows={rows}
          // Only this person's waiting papers: the other paper of a student can belong to someone else.
          owner={member.id}
          targets={waiting}
          parts={config.parts.filter((p) => waiting.some((r) => entryOf(r, p.id).assignedTo === member.id && entryOf(r, p.id).status === "waiting"))}
          team={team.filter((m) => m.id !== member.id)}
          today={today}
          onClose={() => setGiving(false)}
        />
      )}
    </div>
  );
}
