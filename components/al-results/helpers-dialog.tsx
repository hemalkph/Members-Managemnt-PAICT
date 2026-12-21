"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/fx/people";
import { DeleteButton } from "@/components/rare-ui/delete-button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { addAlHelperAction, listAlHelperCandidatesAction, removeAlHelperAction } from "@/lib/actions/al-results";
import type { AlTeamMember } from "@/lib/al-results/types";

/**
 * Helpers on one batch: members added from here, who only claim students and add results.
 * Admin access to A/L Results is still given on the Members page.
 */
export function HelpersDialog({
  open,
  onOpenChange,
  campaignId,
  batchTitle,
  helpers,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaignId: string;
  batchTitle: string;
  helpers: AlTeamMember[];
}) {
  const router = useRouter();
  const [candidates, setCandidates] = useState<{ id: string; fullName: string }[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    let stale = false;
    void listAlHelperCandidatesAction(campaignId).then((res) => {
      if (stale) return;
      if (res.ok) setCandidates(res.data?.candidates ?? []);
      else toast.error(res.error);
    });
    return () => {
      stale = true;
    };
  }, [open, campaignId, helpers.length]);

  function add(id: string) {
    setBusyId(id);
    startTransition(async () => {
      const res = await addAlHelperAction({ campaign_id: campaignId, user_id: id });
      setBusyId(null);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Helper added");
      setCandidates((prev) => prev?.filter((c) => c.id !== id) ?? prev);
      router.refresh();
    });
  }

  function remove(id: string) {
    setBusyId(id);
    startTransition(async () => {
      const res = await removeAlHelperAction({ campaign_id: campaignId, user_id: id });
      setBusyId(null);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Helper removed");
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Helpers on {batchTitle}</DialogTitle>
          <DialogDescription>
            Helpers claim students and add results. They don&apos;t see the other tabs, batch tools or anyone else&apos;s
            students
          </DialogDescription>
        </DialogHeader>

        <section className="space-y-2" aria-label="Current helpers">
          {helpers.length === 0 ? (
            <p className="text-muted-foreground text-sm">No helpers on this batch yet</p>
          ) : (
            <ul className="divide-y rounded-xl border">
              {helpers.map((h) => (
                <li key={h.id} className="flex items-center gap-3 px-3 py-2">
                  <Avatar name={h.fullName} />
                  <span className="min-w-0 flex-1 truncate text-sm">{h.fullName}</span>
                  <DeleteButton
                    label="Remove"
                    confirm="Remove, their open students go back"
                    disabled={busyId === h.id}
                    onConfirm={() => remove(h.id)}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-2" aria-label="Add a helper">
          <p className="text-sm font-medium">Add a member</p>
          <Command className="rounded-xl border">
            {/* 16px on phones so the page doesn't zoom in. */}
            <CommandInput placeholder="Search members" className="text-base sm:text-sm" />
            <CommandList className="max-h-56">
              {candidates === null ? (
                <div className="text-muted-foreground flex items-center gap-2 p-3 text-sm">
                  <Loader2Icon className="size-4 animate-spin" />
                  Loading members
                </div>
              ) : (
                <>
                  <CommandEmpty>No members left to add</CommandEmpty>
                  {candidates.map((c) => (
                    <CommandItem
                      key={c.id}
                      value={`${c.fullName} ${c.id}`}
                      disabled={busyId !== null}
                      onSelect={() => add(c.id)}
                      className="gap-3"
                    >
                      <Avatar name={c.fullName} className="size-7" />
                      <span className="min-w-0 flex-1 truncate">{c.fullName}</span>
                      {busyId === c.id ? (
                        <Loader2Icon className="size-4 animate-spin" />
                      ) : (
                        <UserPlusIcon className="text-muted-foreground size-4" />
                      )}
                    </CommandItem>
                  ))}
                </>
              )}
            </CommandList>
          </Command>
          <p className="text-muted-foreground text-xs">
            Only members without A/L Results access are listed. Give admin access on the Members page
          </p>
        </section>
      </DialogContent>
    </Dialog>
  );
}
