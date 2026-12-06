"use client";

import { useRef, useState, useTransition } from "react";
import { Loader2Icon, RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";
import { WhatsAppPreview } from "@/components/fees/whatsapp-preview";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveAlMessageAction } from "@/lib/actions/al-results";
import {
  AL_MESSAGE_MAX,
  AL_MESSAGE_PLACEHOLDER_HINTS,
  AL_MESSAGE_PLACEHOLDERS,
  alMessageTemplate,
  DEFAULT_AL_MESSAGE,
  renderAlMessage,
} from "@/lib/al-results/message";

/** Edit the campaign's "send us your results" WhatsApp message. */
export function MessageDialog({
  open,
  onOpenChange,
  campaignId,
  examYear,
  savedMessage,
  formLink,
  senderName,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaignId: string;
  examYear: number;
  /** '' means the built-in message. */
  savedMessage: string;
  formLink: string;
  senderName: string;
  onSaved: (message: string) => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState(alMessageTemplate(savedMessage));
  const [pending, startTransition] = useTransition();

  // Start from the saved message each time the dialog opens.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setBody(alMessageTemplate(savedMessage));
  }

  function insert(token: string) {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? body.length;
    const end = el?.selectionEnd ?? body.length;
    setBody(body.slice(0, start) + token + body.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  function save() {
    // Saving the built-in text stores '' so later improvements to it still apply.
    const message = body.trim() === DEFAULT_AL_MESSAGE.trim() ? "" : body.trim();
    startTransition(async () => {
      const res = await saveAlMessageAction({ campaign_id: campaignId, message });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      onSaved(message);
      onOpenChange(false);
    });
  }

  const preview = renderAlMessage(body, { studentName: "Kamal Perera", examYear, formLink, senderName });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>WhatsApp message to students</DialogTitle>
          <DialogDescription>
            Students reply to this message with their results. Paste a reply into the student&apos;s result panel and
            the fields fill in. Keep the lines like &quot;Index Number:&quot; and &quot;Z-Score:&quot; so the reply
            can be read.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="al-message">Message</Label>
            <Textarea
              id="al-message"
              ref={textareaRef}
              rows={16}
              maxLength={AL_MESSAGE_MAX}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="text-sm"
            />
            <div className="flex flex-wrap gap-1.5">
              {AL_MESSAGE_PLACEHOLDERS.map((key) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 font-mono text-xs"
                  title={AL_MESSAGE_PLACEHOLDER_HINTS[key]}
                  onClick={() => insert(`{${key}}`)}
                >
                  {`{${key}}`}
                </Button>
              ))}
            </div>
            <p className="text-muted-foreground text-xs">
              {body.length.toLocaleString()} / {AL_MESSAGE_MAX.toLocaleString()} characters
            </p>
          </div>
          <div className="space-y-2">
            <Label>Preview</Label>
            <WhatsAppPreview text={preview} recipientLabel="Kamal Perera" />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="ghost" disabled={pending} onClick={() => setBody(DEFAULT_AL_MESSAGE)}>
            <RotateCcwIcon className="mr-1.5 size-4" />
            Use the built-in message
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" disabled={pending || !body.trim()} onClick={save}>
              {pending ? <Loader2Icon className="mr-1.5 size-4 animate-spin" /> : null}
              Save message
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
