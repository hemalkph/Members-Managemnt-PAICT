"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CopyIcon, ExternalLinkIcon, Loader2Icon, MessageCircleIcon, RefreshCwIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { createAlCampaignAction } from "@/lib/actions/al-results";
import { renderAlMessage } from "@/lib/al-results/message";
import type { AlCampaign } from "@/lib/al-results/types";

/** The public student form link: open or pause it, copy it, or replace it. */
export function ShareLinkDialog({
  open,
  onOpenChange,
  campaign,
  publicUrl,
  messageTemplate,
  senderName,
  busy,
  onTogglePublicForm,
  onRotateToken,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaign: AlCampaign;
  publicUrl: string;
  messageTemplate: string;
  senderName: string;
  busy: boolean;
  onTogglePublicForm: (open: boolean) => void;
  onRotateToken: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Student form link</DialogTitle>
          <DialogDescription>
            Send this link in WhatsApp groups or to one student, especially students without a NIC. Every answer lands in
            the Submissions tab for the team to check.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-xl border p-4">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Accept student answers</p>
              <p className="text-muted-foreground text-xs">
                {campaign.publicFormOpen ? "The form is open" : "The form is paused, visitors see a closed notice"}
              </p>
            </div>
            <Switch checked={campaign.publicFormOpen} disabled={busy} onCheckedChange={onTogglePublicForm} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="al-public-link" className="text-sm">
              Link, no sign-in needed
            </Label>
            <div className="flex gap-2">
              <Input id="al-public-link" readOnly value={publicUrl} className="font-mono text-xs" />
              <Button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(publicUrl);
                  toast.success("Link copied");
                }}
              >
                <CopyIcon />
                Copy
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" asChild>
              <a href={publicUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLinkIcon />
                Open the form
              </a>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const msg = renderAlMessage(messageTemplate, {
                  studentName: "Student",
                  examYear: campaign.examYear,
                  formLink: publicUrl,
                  senderName,
                });
                void navigator.clipboard?.writeText(msg);
                toast.success("WhatsApp message copied");
              }}
            >
              <MessageCircleIcon />
              Copy WhatsApp message
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={onRotateToken}
              title="Make a new link and turn the old one off"
            >
              <RefreshCwIcon />
              Replace the link
            </Button>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The no-login progress page for the owner and teachers: turn it on, copy it, replace it or turn it off. */
export function ProgressLinkDialog({
  open,
  onOpenChange,
  progressUrl,
  showContacts,
  calling,
  busy,
  onSetLink,
  onSetContacts,
  onSetCalling,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Null while the link is off. */
  progressUrl: string | null;
  showContacts: boolean;
  calling: boolean;
  busy: boolean;
  onSetLink: (on: boolean) => void;
  onSetContacts: (on: boolean) => void;
  onSetCalling: (on: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Progress page link</DialogTitle>
          <DialogDescription>
            Owner and teachers can watch progress without logging in: the analytics, insights and team board,
            updated every minute. It shows student names and results, so share it only with them.
          </DialogDescription>
        </DialogHeader>

        {progressUrl ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="al-progress-link" className="text-sm">
                Link, no sign-in needed
              </Label>
              <div className="flex gap-2">
                <Input id="al-progress-link" readOnly value={progressUrl} className="font-mono text-xs" />
                <Button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(progressUrl);
                    toast.success("Link copied");
                  }}
                >
                  <CopyIcon />
                  Copy
                </Button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-4 rounded-xl border p-4">
              <div className="space-y-0.5">
                <Label htmlFor="al-progress-contacts" className="text-sm font-medium">
                  Show contact numbers
                </Label>
                <p className="text-muted-foreground text-xs">
                  {showContacts
                    ? "Anyone with this link can see a student's phone and WhatsApp numbers"
                    : "Phone and WhatsApp numbers are hidden. Turning this on also shows them to everyone who already has the link"}
                </p>
              </div>
              <Switch id="al-progress-contacts" checked={showContacts} disabled={busy} onCheckedChange={onSetContacts} />
            </div>
            <div className="flex items-center justify-between gap-4 rounded-xl border p-4">
              <div className="space-y-0.5">
                <Label htmlFor="al-progress-calling" className="text-sm font-medium">
                  Allow calling from this link
                </Label>
                <p className="text-muted-foreground text-xs">
                  {!showContacts
                    ? "Turn on contact numbers first"
                    : calling
                      ? "Anyone with this link can record calls. There is no login, so caller names are what people pick or type"
                      : "Adds a Calls tab for ringing the top students. Anyone with this link will be able to record calls"}
                </p>
              </div>
              <Switch
                id="al-progress-calling"
                checked={showContacts && calling}
                disabled={busy || !showContacts}
                onCheckedChange={onSetCalling}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" asChild>
                <a href={progressUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLinkIcon />
                  Open the page
                </a>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => onSetLink(true)}
                title="Make a new link and turn the old one off"
              >
                <RefreshCwIcon />
                Replace the link
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => onSetLink(false)}>
                Turn off
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-4 rounded-xl border p-4">
            <p className="text-muted-foreground text-sm">The link is off. Turn it on to get one</p>
            <Button type="button" size="sm" disabled={busy} onClick={() => onSetLink(true)}>
              {busy && <Loader2Icon className="animate-spin" />}
              Turn on
            </Button>
          </div>
        )}

        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A new exam year: its own students, queue, analytics and form link. */
export function CreateBatchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [year, setYear] = useState("2026");
  const [title, setTitle] = useState("2026 A/L Results");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createAlCampaignAction({ exam_year: Number(year), title: title.trim() });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Batch created");
      onOpenChange(false);
      router.push(`/admin/al-results?campaign=${res.data?.id ?? ""}`);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New A/L Results batch</DialogTitle>
          <DialogDescription>
            Each exam year gets its own student list, checking queue, analytics and student form link.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="al-year">Exam year</Label>
            <Input
              id="al-year"
              type="number"
              min={2020}
              max={2040}
              required
              value={year}
              onChange={(e) => {
                setYear(e.target.value);
                if (e.target.value.length === 4) setTitle(`${e.target.value} A/L Results`);
              }}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="al-title">Name</Label>
            <Input
              id="al-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="2026 A/L Results"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2Icon className="animate-spin" />}
              Create batch
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
