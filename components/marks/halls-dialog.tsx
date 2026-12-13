"use client";

import { useState } from "react";
import { CheckIcon } from "lucide-react";
import { toast } from "sonner";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { MemberLine } from "@/components/marks/member-line";
import { plural } from "@/components/marks/parts";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Toggle } from "@/components/ui/toggle";
import { setHallsAction, setOperatorsAddAction } from "@/lib/actions/marks";
import type { Centre } from "@/lib/marks/details-queries";
import type { HallPeople } from "@/lib/marks/types";

const OFFLINE = { ok: false as const, error: "There is no connection. Try again." };
const MANY = 8;

/** Who marks in which hall. Every tap is saved at once. */
export function HallsDialog({
  people,
  canAdd,
  operatorsAdd,
  centres,
  mainAdmin,
  onClose,
}: HallPeople & { centres: Centre[]; mainAdmin: boolean; onClose: () => void }) {
  const [changed, setChanged] = useState<Record<string, string[]>>({});
  const [everyOperator, setEveryOperator] = useState(operatorsAdd);
  const [q, setQ] = useState("");
  const shown = people.filter((p) => p.fullName.toLowerCase().includes(q.trim().toLowerCase()));

  const change = async (person: HallPeople["people"][number], centreId: string) => {
    const before = changed[person.id] ?? person.halls;
    const halls = before.includes(centreId) ? before.filter((id) => id !== centreId) : [...before, centreId];
    const put = (list: string[]) => setChanged((c) => ({ ...c, [person.id]: list }));
    put(halls);
    const res = await setHallsAction({ userId: person.id, centreIds: halls }).catch(() => OFFLINE);
    if (!res.ok) {
      put(before);
      toast.error(res.error);
    } else if (res.data) {
      toast.info(`${person.fullName} still has ${plural(res.data, "waiting paper")} outside these halls`, {
        description: "Give them to someone else in Team.",
      });
    }
  };

  const turn = async (on: boolean) => {
    setEveryOperator(on);
    const res = await setOperatorsAddAction(on).catch(() => OFFLINE);
    if (res.ok) return;
    setEveryOperator(!on);
    toast.error(res.error);
  };

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title="Markers and halls"
      description="Choose the halls each person marks"
      className="sm:max-w-xl"
    >
      <div className="grid gap-4 md:max-h-[75dvh] md:overflow-y-auto md:p-1">
        <p className="text-muted-foreground text-sm">
          A marker enters marks only for students of their halls, or students with no hall yet.{" "}
          {canAdd
            ? "The first hall opens the Marks desk for a member. Without a hall they cannot open it."
            : "Only members who already have the Marks desk show here. A main admin gives it in Members."}
        </p>
        {people.length > MANY && (
          <Input type="search" aria-label="Find a member" placeholder="Find a member" value={q} onChange={(e) => setQ(e.target.value)} className="h-11 text-base md:h-9" />
        )}
        <ul className="bg-card divide-y rounded-xl border">
          {shown.map((p) => {
            const halls = changed[p.id] ?? p.halls;
            return (
              <li key={p.id} className="grid gap-3 p-3">
                <MemberLine member={{ ...p, markingRole: false, canEdit: true, daysOff: [] }} today="" />
                {p.operator ? (
                  <p className="text-muted-foreground pl-11 text-sm">Operator, marks every hall</p>
                ) : p.readOnly && !mainAdmin ? (
                  <p className="text-muted-foreground pl-11 text-sm">Read only. A main admin can change this in Members.</p>
                ) : (
                  <div role="group" aria-label={`Halls of ${p.fullName}`} className="flex flex-wrap gap-2 pl-11">
                    {centres
                      .filter((c) => c.active || halls.includes(c.id))
                      .map((c) => (
                        <Toggle
                          key={c.id}
                          variant="outline"
                          pressed={halls.includes(c.id)}
                          onPressedChange={() => void change(p, c.id)}
                          className="data-[state=on]:border-primary/50 data-[state=on]:bg-primary/10 h-11 rounded-full px-3 font-normal md:h-8"
                        >
                          {halls.includes(c.id) && <CheckIcon strokeWidth={1.5} />}
                          {c.name}
                        </Toggle>
                      ))}
                  </div>
                )}
              </li>
            );
          })}
          {!shown.length && <li className="text-muted-foreground p-4 text-sm">No member has this name</li>}
        </ul>
        {mainAdmin && (
          <label className="flex min-h-11 items-center justify-between gap-4 text-sm">
            <span className="grid gap-0.5">
              Operators can add markers
              <span className="text-muted-foreground text-xs">
                {everyOperator ? "An Operator can give a hall to any member" : "Only main admins can make a member a marker"}
              </span>
            </span>
            <Switch checked={everyOperator} onCheckedChange={(on) => void turn(on)} />
          </label>
        )}
      </div>
    </StepSheet>
  );
}
