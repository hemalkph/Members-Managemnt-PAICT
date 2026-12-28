"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/animate-ui/components/radix/dialog";
import type { IssueJob, IssuesSetup } from "@/lib/issues/types";
import { cn } from "@/lib/utils";
import type { IssuesApi } from "./api";
import { Face, Pick, Press, SI } from "./ui";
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
  const save = async (user: string, name: string, job: IssueJob, added: boolean) => {
    setBusy(user);
    const res = await store.act({}, () => api.saveMember({ user, job }));
    setBusy(null);
    if (res.ok && added) toast(`${name} can open Student issues now`);
  };
  const remove = async (user: string, name: string) => {
    setBusy(user);
    const res = await store.act({}, () => api.removeMember(user));
    setBusy(null);
    if (res.ok) toast(`${name} is out${res.data ? `. ${res.data} of their issues wait for anyone again` : ""}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn(SI, "si-dialog")} data-lenis-prevent>
        <DialogTitle>Who works here</DialogTitle>
        <DialogDescription>
          Only these people and main admins can open this page. They need two-step login. Everybody sees every issue. The choice only
          says which ones come first in their list.
        </DialogDescription>
        <ul className="si-members">
          {setup.team
            .filter((t) => !t.owner)
            .map((t) => (
              <li key={t.id}>
                <Face name={t.name} />
                <b>{t.name}</b>
                <div className="si-picks" role="group" aria-label={`What comes first for ${t.name}`}>
                  {(
                    [
                      ["whatsapp", "Tutes and post first"],
                      ["lms", "LMS first"],
                    ] as const
                  ).map(([job, label]) => (
                    <Pick key={job} on={t.job === job} disabled={busy === t.id} onClick={() => t.job !== job && void save(t.id, t.name, job, false)}>
                      {label}
                    </Pick>
                  ))}
                </div>
                <Press tone="plain" disabled={busy === t.id} onClick={() => void remove(t.id, t.name)}>
                  Remove
                </Press>
              </li>
            ))}
        </ul>
        {candidates.length > 0 && (
          <fieldset className="si-picks">
            <legend>Add someone</legend>
            {candidates.map((c) => (
              <Pick key={c.id} on={false} disabled={busy === c.id} onClick={() => void save(c.id, c.full_name, "whatsapp", true)}>
                {c.full_name}
              </Pick>
            ))}
          </fieldset>
        )}
      </DialogContent>
    </Dialog>
  );
}
