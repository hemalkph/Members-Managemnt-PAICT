"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronLeftIcon, MessageCircleIcon, SkipForwardIcon } from "lucide-react";
import { toast } from "sonner";
import { WhatsAppPreview } from "@/components/fees/whatsapp-preview";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { markAlMessagedAction } from "@/lib/actions/al-results";
import { renderAlMessage } from "@/lib/al-results/message";
import { alWhatsAppUrl, isResultRecorded, type AlStudent } from "@/lib/al-results/types";
import { formatPhoneDisplay } from "@/lib/fees/phone";

const phoneOf = (s: AlStudent) => s.whatsappNorm || s.mobileNorm;

/** Students in the current list who still need asking, in list order. */
export function messageQueue(students: AlStudent[], skipMessaged: boolean): AlStudent[] {
  return students.filter((s) => phoneOf(s) && !isResultRecorded(s) && !(skipMessaged && s.messagedAt));
}

/** Step through students one by one; each tap opens WhatsApp with that student's message. */
export function SendMessagesDialog({
  open,
  onOpenChange,
  students,
  template,
  examYear,
  formLink,
  senderName,
  onMessaged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The students shown in the list right now (filters applied). */
  students: AlStudent[];
  template: string;
  examYear: number;
  formLink: string;
  senderName: string;
  onMessaged: (studentId: string, messagedAt: string) => void;
}) {
  const router = useRouter();
  const [skipMessaged, setSkipMessaged] = useState(true);
  // The queue is fixed when the dialog opens, so students don't vanish as they are marked.
  const [queue, setQueue] = useState<AlStudent[]>([]);
  const [index, setIndex] = useState(0);
  const [sent, setSent] = useState(0);

  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setQueue(messageQueue(students, skipMessaged));
      setIndex(0);
      setSent(0);
    }
  }

  function changeSkip(next: boolean) {
    setSkipMessaged(next);
    setQueue(messageQueue(students, next));
    setIndex(0);
  }

  const current = queue[index];
  const done = index >= queue.length;
  const message = current
    ? renderAlMessage(template, { studentName: current.fullName, examYear, formLink, senderName })
    : "";

  function change(next: boolean) {
    onOpenChange(next);
    // Once for the whole queue: marking a student does not revalidate, and an old list would offer them again.
    if (!next && sent > 0) router.refresh();
  }

  function opened() {
    if (!current) return;
    const id = current.id;
    setSent((n) => n + 1);
    setIndex((i) => i + 1);
    void markAlMessagedAction(id).then((res) => {
      if (res.ok && res.data) onMessaged(id, res.data.messagedAt);
      else if (!res.ok) toast.error(res.error);
    });
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Ask students for their results</DialogTitle>
          <DialogDescription>
            Goes through the students in the list as it is filtered now, leaving out students without a number and
            students whose result is already in. Replies come to your WhatsApp.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="al-skip-messaged" className="text-sm font-normal">
            Leave out students already messaged
          </Label>
          <Switch id="al-skip-messaged" checked={skipMessaged} onCheckedChange={changeSkip} />
        </div>

        {queue.length === 0 ? (
          <p className="text-muted-foreground py-8 text-center text-sm">Nobody in this list needs a message.</p>
        ) : done ? (
          <div className="space-y-3 py-6 text-center">
            <p className="font-medium">All done. You opened {sent.toLocaleString()} messages.</p>
            <Button type="button" variant="outline" onClick={() => change(false)}>
              Close
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{current.fullName}</p>
                <p className="text-muted-foreground font-mono text-xs">
                  {formatPhoneDisplay(phoneOf(current)!)}
                  {current.messagedAt ? ` · messaged ${new Date(current.messagedAt).toLocaleDateString()}` : ""}
                </p>
              </div>
              <p className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {(index + 1).toLocaleString()} of {queue.length.toLocaleString()}
              </p>
            </div>

            <WhatsAppPreview text={message} recipientLabel={current.fullName} className="max-h-72 overflow-y-auto" />

            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="ghost" size="sm" disabled={index === 0} onClick={() => setIndex(index - 1)}>
                <ChevronLeftIcon className="mr-1 size-4" />
                Back
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setIndex(index + 1)}>
                  <SkipForwardIcon className="mr-1.5 size-4" />
                  Skip
                </Button>
                <Button type="button" size="sm" asChild>
                  <a href={alWhatsAppUrl(phoneOf(current)!, message)} target="_blank" rel="noopener noreferrer" onClick={opened}>
                    <MessageCircleIcon className="mr-1.5 size-4" />
                    Open WhatsApp
                  </a>
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
