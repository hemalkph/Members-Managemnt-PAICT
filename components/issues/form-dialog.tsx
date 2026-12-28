"use client";

import { useState } from "react";
import { CopyIcon, ExternalLinkIcon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/animate-ui/components/radix/dialog";
import { Switch } from "@/components/ui/switch";
import { formGreeting } from "@/lib/issues/rules";
import type { IssuesSetup } from "@/lib/issues/types";
import type { IssuesApi } from "./api";
import { Btn, copy } from "./ui";
import type { Issues } from "./use-issues";

/** The form students fill in themselves: its link, the message that carries it, and the switch. Only for main admins. */
export function FormDialog({ open, onOpenChange, api, store, setup }: { open: boolean; onOpenChange: (open: boolean) => void; api: IssuesApi; store: Issues; setup: IssuesSetup }) {
  const { url, open: isOpen } = setup.help;
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="text-sm" data-lenis-prevent>
        <DialogTitle className="text-base">Student form</DialogTitle>
        <DialogDescription className="text-sm">
          Students report a problem here themselves and get their ticket number. It lands in this sheet as Pending, marked From student.
        </DialogDescription>
        {url ? (
          <>
            <label className="flex min-h-10 items-center justify-between gap-3">
              <span>{isOpen ? "The form is open" : "The form is closed. Tickets students already have still open"}</span>
              <Switch
                checked={isOpen}
                disabled={busy}
                onCheckedChange={(next) => {
                  setBusy(true);
                  void store.act({}, () => api.switchForm(next)).then(() => setBusy(false));
                }}
              />
            </label>
            <div className="bg-muted/60 flex items-center gap-2 rounded-lg py-1 pr-1 pl-3">
              <span className="min-w-0 flex-1 truncate">{url.replace(/^https?:\/\//, "")}</span>
              <Btn onClick={() => copy(url, "Link")} className="font-normal">
                <CopyIcon /> Copy link
              </Btn>
              <a href={url} target="_blank" rel="noreferrer" aria-label="Open the form" className="hover:bg-accent focus-visible:ring-ring/60 grid size-9 place-items-center rounded-md outline-none focus-visible:ring-2 md:size-8">
                <ExternalLinkIcon className="size-4" />
              </a>
            </div>
            <section>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <h3 className="font-medium">For the greeting message in WhatsApp Business</h3>
                <Btn onClick={() => copy(formGreeting(url), "Message")} className="font-normal">
                  <CopyIcon /> Copy
                </Btn>
              </div>
              <p className="rounded-lg border px-3 py-2 break-words whitespace-pre-line">{formGreeting(url)}</p>
            </section>
          </>
        ) : (
          <p className="bg-muted/60 rounded-lg px-3 py-2">The students have no address yet. Add STUDENT_HOST in Vercel to turn this on.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
