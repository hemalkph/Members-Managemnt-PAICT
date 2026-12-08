"use client";

import { useState, useTransition } from "react";
import { Loader2Icon, MessageCircleIcon } from "lucide-react";
import { toast } from "sonner";
import { Inspector } from "@/components/class-desk/inspector";
import { StatusDot, type DotTone } from "@/components/fx/status-dot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { setFeeFollowupAction } from "@/lib/actions/fees";
import { formatDateTime } from "@/lib/core/format";
import type { ComparedStudent } from "@/lib/fees/compare";
import { formatPhoneDisplay } from "@/lib/fees/phone";
import { QUICK_LABELS } from "@/lib/fees/templates";
import type { FeeFollowupStatus } from "@/lib/supabase/database.types";

const DUE_STATUS: Record<FeeFollowupStatus, { label: string; tone: DotTone }> = {
  pending: { label: "To message", tone: "warning" },
  messaged: { label: "Messaged", tone: "info" },
  promised: { label: "Promised to pay", tone: "success" },
  excused: { label: "Excused", tone: "muted" },
  dropped: { label: "Left class", tone: "muted" },
  cant_afford: { label: "Can't afford", tone: "muted" },
  moved_class: { label: "Moved class", tone: "muted" },
};

// Outcomes set on the Renewals page: offered only for a row that already has one, so saving keeps it.
const RENEWAL_OUTCOMES: FeeFollowupStatus[] = ["promised", "cant_afford", "moved_class"];

/** How a row's status reads in the list and the sheet. */
export function rowStatus(s: ComparedStudent): { label: string; tone: DotTone } {
  if (s.kind === "due") return DUE_STATUS[s.followupStatus];
  if (s.kind === "paid") return { label: "Paid both months", tone: "success" };
  return { label: s.isNewStudent ? "New student" : "Paid this month", tone: "info" };
}

export type FollowupPatch = { studentKey: string; status: FeeFollowupStatus; label: string; note: string };

/** One student: contact, message history and the follow-up (status, label, note). Read-only without edit access. */
export function StudentSheet({
  student,
  open,
  onOpenChange,
  classId,
  dueMonth,
  canEdit,
  canMessage,
  sending,
  onWhatsApp,
  onSaved,
}: {
  student: ComparedStudent | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  classId: string;
  dueMonth: string;
  canEdit: boolean;
  /** A template exists, so a message can be written. */
  canMessage: boolean;
  sending: boolean;
  onWhatsApp: (s: ComparedStudent) => void;
  onSaved: (patch: FollowupPatch) => void;
}) {
  if (!student) return null;
  const s = student;
  const status = rowStatus(s);
  const formId = `followup-${s.studentKey}`;
  const editable = canEdit && s.kind === "due";
  const sendable = s.kind === "due" && Boolean(s.contactPhone) && canMessage;

  return (
    <Inspector
      open={open}
      onOpenChange={onOpenChange}
      title={s.fullName}
      description={[s.institute, s.district].filter(Boolean).join(" · ") || undefined}
      contentKey={s.studentKey}
      footer={
        (sendable || editable) && (
          <div className="flex flex-wrap justify-end gap-2">
            {sendable && (
              <Button variant="outline" onClick={() => onWhatsApp(s)} disabled={sending}>
                {sending ? <Loader2Icon className="animate-spin" /> : <MessageCircleIcon />} Open WhatsApp
              </Button>
            )}
            {editable && (
              <Button type="submit" form={formId}>
                Save
              </Button>
            )}
          </div>
        )
      }
    >
      <div className="grid gap-5 text-sm">
        <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-2">
          <dt className="text-muted-foreground">WhatsApp</dt>
          <dd className="font-mono tabular-nums">
            {s.contactPhone ? formatPhoneDisplay(s.contactPhone) : <span className="font-sans">No WhatsApp</span>}
            {s.contactPhoneChanged && (
              <span className="text-muted-foreground block font-sans">
                New number
                {s.previousMessagedPhone ? `, messaged before on ${formatPhoneDisplay(s.previousMessagedPhone)}` : ""}
              </span>
            )}
          </dd>
          {!s.contactPhone && s.mobileNorm && (
            <>
              <dt className="text-muted-foreground">Mobile</dt>
              <dd className="font-mono tabular-nums">{formatPhoneDisplay(s.mobileNorm)}</dd>
            </>
          )}
          {s.email && (
            <>
              <dt className="text-muted-foreground">Gmail</dt>
              <dd className="truncate">{s.email}</dd>
            </>
          )}
          {s.currentEmail && (
            <>
              <dt className="text-muted-foreground">New Gmail</dt>
              <dd className="truncate">{s.currentEmail}</dd>
            </>
          )}
          {(s.kind === "due" ? s.prevAmount : s.currAmount) !== null && (
            <>
              <dt className="text-muted-foreground">Fee</dt>
              <dd className="font-mono tabular-nums">
                Rs. {(s.kind === "due" ? s.prevAmount : s.currAmount)?.toLocaleString("en-LK")}
              </dd>
            </>
          )}
          {s.kind === "paid" && s.matchKind && s.matchKind !== "email" && (
            <>
              <dt className="text-muted-foreground">Matched by</dt>
              <dd>{s.matchKind}</dd>
            </>
          )}
          {!editable && (
            <>
              <dt className="text-muted-foreground">Status</dt>
              <dd>
                <StatusDot tone={status.tone} label={status.label} />
              </dd>
            </>
          )}
          {s.kind === "due" && (
            <>
              <dt className="text-muted-foreground">Messages</dt>
              <dd>
                {s.messageCount === 0
                  ? "Not messaged yet"
                  : `${s.messageCount} sent${s.lastMessagedAt ? `, last ${formatDateTime(s.lastMessagedAt)}` : ""}${
                      s.lastMessagedByName ? ` by ${s.lastMessagedByName.split(" ")[0]}` : ""
                    }`}
              </dd>
            </>
          )}
        </dl>

        {editable ? (
          <FollowupForm
            // Fresh form state whenever the student or their saved follow-up changes.
            key={`${s.studentKey}|${s.followupStatus}|${s.customLabel}|${s.exportLabel}|${s.note}`}
            id={formId}
            student={s}
            classId={classId}
            dueMonth={dueMonth}
            onSaved={onSaved}
          />
        ) : (
          (s.primaryLabel || s.note) && (
            <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-2">
              {s.primaryLabel && (
                <>
                  <dt className="text-muted-foreground">Label</dt>
                  <dd>{s.primaryLabel}</dd>
                </>
              )}
              {s.note && (
                <>
                  <dt className="text-muted-foreground">Note</dt>
                  <dd className="whitespace-pre-line">{s.note}</dd>
                </>
              )}
            </dl>
          )
        )}
      </div>
    </Inspector>
  );
}

function FollowupForm({
  id,
  student,
  classId,
  dueMonth,
  onSaved,
}: {
  id: string;
  student: ComparedStudent;
  classId: string;
  dueMonth: string;
  onSaved: (patch: FollowupPatch) => void;
}) {
  const [status, setStatus] = useState<FeeFollowupStatus>(student.followupStatus);
  const [label, setLabel] = useState(student.customLabel || student.exportLabel || "");
  const [note, setNote] = useState(student.note);
  const [pending, startTransition] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await setFeeFollowupAction({
        class_id: classId,
        due_month: dueMonth,
        student_key: student.studentKey,
        student_name: student.fullName,
        email_norm: student.emailNorm,
        whatsapp_norm: student.contactPhoneChanged ? student.previousMessagedPhone : student.contactPhone,
        status,
        label: label.trim(),
        note: note.trim(),
        increment_message: false,
      }).catch(() => null);
      if (!res?.ok) {
        toast.error(res ? res.error : "Could not save. Check the connection and try again");
        return;
      }
      toast.success(`Saved ${student.fullName}`);
      onSaved({ studentKey: student.studentKey, status, label: label.trim(), note: note.trim() });
    });
  };

  return (
    <form id={id} onSubmit={submit} className="grid gap-4" aria-busy={pending}>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-status`}>Status</Label>
        <Select value={status} onValueChange={(v) => setStatus(v as FeeFollowupStatus)} disabled={pending}>
          <SelectTrigger id={`${id}-status`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(["pending", "messaged", "excused", "dropped"] as const).map((v) => (
              <SelectItem key={v} value={v}>
                {DUE_STATUS[v].label}
              </SelectItem>
            ))}
            {RENEWAL_OUTCOMES.includes(student.followupStatus) && (
              <SelectItem value={student.followupStatus}>
                {DUE_STATUS[student.followupStatus].label} (set on Renewals)
              </SelectItem>
            )}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-label`}>Label</Label>
        <Input
          id={`${id}-label`}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Free card, Half card"
          maxLength={80}
          disabled={pending}
        />
        <div className="flex flex-wrap gap-1 pt-1">
          {QUICK_LABELS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={pending}
              onClick={() => {
                setLabel(chip);
                if (chip === "Free card") setStatus("excused");
                if (chip === "Left class") setStatus("dropped");
              }}
              className="bg-muted hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 rounded-md px-2 py-1 text-xs transition-colors duration-200 outline-none focus-visible:ring-[3px]"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-note`}>Note</Label>
        <Textarea
          id={`${id}-note`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="From the call or the chat"
          rows={3}
          maxLength={500}
          disabled={pending}
        />
      </div>
      {pending && (
        <p className="text-muted-foreground flex items-center gap-2 text-xs">
          <Loader2Icon className="size-3.5 animate-spin" aria-hidden /> Saving
        </p>
      )}
    </form>
  );
}
