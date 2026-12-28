"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/animate-ui/components/radix/dialog";
import type { IssuesSetup } from "@/lib/issues/types";
import type { IssuesApi } from "./api";
import { Btn, Face, Stars } from "./ui";
import type { Issues } from "./use-issues";

export type Candidate = { id: string; full_name: string };

/** Who works on this page. Only main admins open it, and the database checks that again. */
export function TeamDialog({
  open,
  onOpenChange,
  api,
  store,
  setup,
  candidates,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: IssuesApi;
  store: Issues;
  setup: IssuesSetup;
  candidates: Candidate[];
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const add = async (user: string, name: string) => {
    setBusy(user);
    const res = await store.act({}, () => api.addMember(user));
    setBusy(null);
    if (res.ok) toast(`${name} can open Student issues now`);
  };
  const remove = async (user: string, name: string) => {
    setBusy(user);
    const res = await store.act({}, () => api.removeMember(user));
    setBusy(null);
    if (res.ok) toast(`${name} is out${res.data ? `. ${res.data} of their issues are for anyone again` : ""}`);
  };

  const team = setup.team.filter((t) => !t.owner);
  const rated = setup.help.people;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="text-sm" data-lenis-prevent>
        <DialogTitle className="text-base">Who works here</DialogTitle>
        <DialogDescription className="text-sm">
          Only these people and main admins can open this page. They need two-step login. Everybody here can add issues and change the
          status and person of any issue, and every change keeps their name.
        </DialogDescription>
        <ul className="divide-y rounded-lg border">
          {team.map((t) => (
            <li key={t.id} className="flex items-center gap-2 py-1.5 pr-1.5 pl-3">
              <Face name={t.name} />
              <span className="min-w-0 flex-1 truncate">{t.name}</span>
              {rated?.[t.id] && (
                <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
                  <Stars n={rated[t.id].stars} /> from {rated[t.id].n} {rated[t.id].n === 1 ? "student" : "students"}
                </span>
              )}
              <Btn tone="plain" className="font-normal" disabled={busy === t.id} onClick={() => void remove(t.id, t.name)}>
                Remove
              </Btn>
            </li>
          ))}
          {!team.length && <li className="text-muted-foreground px-3 py-2.5">Nobody yet. Add someone below</li>}
        </ul>
        {candidates.length > 0 && (
          <fieldset>
            <legend className="mb-1.5 font-medium">Add someone</legend>
            <div className="flex flex-wrap gap-1.5">
              {candidates.map((c) => (
                <Btn key={c.id} className="font-normal" disabled={busy === c.id} onClick={() => void add(c.id, c.full_name)}>
                  <Face name={c.full_name} /> {c.full_name}
                </Btn>
              ))}
            </div>
          </fieldset>
        )}
      </DialogContent>
    </Dialog>
  );
}
