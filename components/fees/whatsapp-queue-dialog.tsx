"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeftIcon, ChevronRightIcon, SlidersHorizontalIcon, SmilePlusIcon } from "lucide-react";
import { toast } from "sonner";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { MoreMenu } from "@/components/class-desk/more-menu";
import { NumberTick } from "@/components/class-desk/number-tick";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { WhatsAppPreview } from "@/components/fees/whatsapp-preview";
import { Stamp } from "@/components/fx/stamp";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { setFeeFollowupAction } from "@/lib/actions/fees";
import { inFlight } from "@/lib/core/in-flight";
import type { ComparedStudent } from "@/lib/fees/compare";
import { formatPhoneDisplay } from "@/lib/fees/phone";
import type { FeeTemplateItem } from "@/lib/fees/queries";
import { inReminderQueue, isClosedFollowup } from "@/lib/fees/renewals";
import { EMOJI_GROUPS, feeWhatsAppUrl, renderFeeMessage, templateUsesTutes } from "@/lib/fees/templates";
import type { FeeFollowupStatus } from "@/lib/supabase/database.types";
import { tween } from "@/lib/motion";

// Keys typed here belong to the field or menu, not the queue.
const FIELD =
  "input,textarea,select,[contenteditable=true],[role=listbox],[role=menu],[data-radix-popper-content-wrapper]";

/** Message the due students one at a time: Enter opens WhatsApp and marks sent, arrows move through the queue. */
export function WhatsAppQueueDialog({
  open,
  onOpenChange,
  students,
  templates,
  initialTemplateId,
  classId,
  className,
  dueMonth,
  dueMonthLabel,
  prevMonthLabel,
  currMonthTutes,
  nextMonthTutes,
  canEdit,
  onStudentUpdated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  students: ComparedStudent[];
  templates: FeeTemplateItem[];
  initialTemplateId: string;
  classId: string;
  className: string;
  dueMonth: string;
  dueMonthLabel: string;
  prevMonthLabel: string;
  currMonthTutes: string[];
  nextMonthTutes: string[];
  canEdit: boolean;
  onStudentUpdated: (patch: {
    studentKey: string;
    status: FeeFollowupStatus;
    messageCount?: number;
    lastMessagedAt?: string | null;
  }) => void;
}) {
  const reduce = useReducedMotion();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [templateId, setTemplateId] = useState(initialTemplateId || templates[0]?.id || "");
  const [includeMessaged, setIncludeMessaged] = useState(false);
  const [skipFreeCards, setSkipFreeCards] = useState(true);
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const [customDraft, setCustomDraft] = useState<{ key: string; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  // Enter, a click and a held key all reach openAndMarkSent: only one send runs at a time.
  const [sendGuard] = useState(inFlight);

  // Start from the top with the page's template whenever the queue opens or the class or month changes.
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevContextKey, setPrevContextKey] = useState(`${classId}|${dueMonth}`);
  const contextKey = `${classId}|${dueMonth}`;
  if ((open && !prevOpen) || contextKey !== prevContextKey) {
    setPrevOpen(open);
    setPrevContextKey(contextKey);
    setTemplateId(initialTemplateId || templates[0]?.id || "");
    setIndex(0);
    setCustomDraft(null);
  } else if (open !== prevOpen) {
    setPrevOpen(open);
  }

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === templateId) ?? templates[0] ?? null,
    [templates, templateId],
  );

  // Due students not yet messaged, plus messaged ones whose WhatsApp number changed since.
  const queue = useMemo(
    () =>
      students.filter((s) => inReminderQueue(s, includeMessaged) && !(skipFreeCards && /free/i.test(s.primaryLabel))),
    [students, includeMessaged, skipFreeCards],
  );

  const safeIndex = queue.length === 0 ? 0 : Math.min(index, queue.length - 1);
  const current = queue[safeIndex] ?? null;

  const renderedDefault = useMemo(() => {
    if (!current || !activeTemplate) return "";
    return renderFeeMessage(activeTemplate.body, {
      fullName: current.fullName,
      className,
      monthLabel: dueMonthLabel,
      prevMonthLabel,
      amount: current.prevAmount,
      institute: current.institute,
      label: current.primaryLabel,
      tutes: currMonthTutes,
      nextMonthTutes,
    });
  }, [current, activeTemplate, className, dueMonthLabel, prevMonthLabel, currMonthTutes, nextMonthTutes]);

  const missingTutesWarning = Boolean(
    activeTemplate && templateUsesTutes(activeTemplate.body) && currMonthTutes.length === 0,
  );

  const draftKey = current ? `${current.studentKey}:${activeTemplate?.id ?? ""}` : "";
  const messageText = customDraft && customDraft.key === draftKey ? customDraft.text : renderedDefault;

  const totalDueActive = students.filter((s) => s.kind === "due" && !isClosedFollowup(s.followupStatus)).length;
  const messagedCount = students.filter(
    (s) => s.kind === "due" && (s.followupStatus === "messaged" || s.followupStatus === "promised"),
  ).length;

  const go = (step: number) => {
    setDir(step);
    setIndex(Math.min(Math.max(safeIndex + step, 0), Math.max(queue.length - 1, 0)));
  };

  const insertEmoji = (emoji: string) => {
    const el = textareaRef.current;
    const base = messageText;
    if (!el) {
      setCustomDraft({ key: draftKey, text: `${base}${emoji}` });
      return;
    }
    const start = el.selectionStart ?? base.length;
    const end = el.selectionEnd ?? base.length;
    setCustomDraft({ key: draftKey, text: `${base.slice(0, start)}${emoji}${base.slice(end)}` });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  /** Opens the chat with the message, then marks the student sent; resolves whether that worked. */
  const openAndMarkSent = async (): Promise<boolean> => (await sendGuard.run("send", sendCurrent)) ?? false;
  const sendCurrent = async (): Promise<boolean> => {
    if (!current?.contactPhone || pending) return false;
    window.open(feeWhatsAppUrl(current.contactPhone, messageText), "_blank", "noopener,noreferrer");
    if (!canEdit) return true;
    const student = current;
    const res = await setFeeFollowupAction({
      class_id: classId,
      due_month: dueMonth,
      student_key: student.studentKey,
      student_name: student.fullName,
      email_norm: student.emailNorm,
      whatsapp_norm: student.contactPhone,
      status: "messaged",
      template_id: activeTemplate?.id ?? null,
      increment_message: true,
    }).catch(() => null);
    if (!res?.ok) {
      toast.error(res ? res.error : "Could not mark as sent. Check the connection and try again");
      return false;
    }
    setDir(1);
    onStudentUpdated({
      studentKey: student.studentKey,
      status: "messaged",
      messageCount: res.data?.messageCount,
      lastMessagedAt: res.data?.lastMessagedAt,
    });
    setCustomDraft(null);
    // A messaged student leaves the queue on their own; with messaged ones kept in, step past them.
    if (includeMessaged) setIndex(Math.min(safeIndex + 1, Math.max(0, queue.length - 1)));
    return true;
  };

  const markStatus = (status: "excused" | "dropped") => {
    if (!current || !canEdit) return;
    const student = current;
    startTransition(async () => {
      const res = await setFeeFollowupAction({
        class_id: classId,
        due_month: dueMonth,
        student_key: student.studentKey,
        student_name: student.fullName,
        email_norm: student.emailNorm,
        whatsapp_norm: student.contactPhone,
        status,
        increment_message: false,
      }).catch(() => null);
      if (!res?.ok) {
        toast.error(res ? res.error : "Could not save. Check the connection and try again");
        return;
      }
      toast.success(`${student.fullName} marked ${status === "excused" ? "excused" : "as left class"}`);
      setDir(1);
      onStudentUpdated({ studentKey: student.studentKey, status });
      setCustomDraft(null);
    });
  };

  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      toast.success("Message copied");
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  // Enter sends, arrows move. Esc is the dialog's own.
  const keys = useRef({ send: openAndMarkSent, go });
  useEffect(() => {
    keys.current = { send: openAndMarkSent, go };
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || t?.closest(FIELD)) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        keys.current.go(e.key === "ArrowRight" ? 1 : -1);
      } else if (e.key === "Enter" && !e.repeat && !t?.closest("button,a")) {
        e.preventDefault();
        void keys.current.send();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <StepSheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Send reminders, ${className}`}
      description={`Due students for ${dueMonthLabel}, one at a time`}
      className="max-h-[92svh] overflow-y-auto sm:max-w-3xl"
    >
      <div className="grid gap-4">
        <div className="flex items-center gap-3">
          <div className="grid flex-1 gap-1.5">
            <p className="text-muted-foreground text-sm">
              <NumberTick value={messagedCount} className="text-foreground font-mono" /> of{" "}
              <span className="font-mono tabular-nums">{totalDueActive}</span> messaged
            </p>
            <div className="bg-muted h-1 overflow-hidden rounded-full">
              <motion.div
                className="bg-primary h-full origin-left rounded-full"
                initial={false}
                animate={{ scaleX: totalDueActive > 0 ? messagedCount / totalDueActive : 1 }}
                transition={tween("move")}
              />
            </div>
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm">
                <SlidersHorizontalIcon /> Queue settings
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="grid w-72 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="queue-tpl">Template</Label>
                <Select
                  value={activeTemplate?.id ?? ""}
                  onValueChange={(v) => {
                    setTemplateId(v);
                    setCustomDraft(null);
                  }}
                >
                  <SelectTrigger id="queue-tpl" className="w-full">
                    <SelectValue placeholder="Choose a template" />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
                Skip free cards
                <Switch checked={skipFreeCards} onCheckedChange={setSkipFreeCards} />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
                Include already messaged
                <Switch
                  checked={includeMessaged}
                  onCheckedChange={(v) => {
                    setIncludeMessaged(v);
                    setIndex(0);
                  }}
                />
              </label>
            </PopoverContent>
          </Popover>
        </div>

        {missingTutesWarning && (
          <p className="text-muted-foreground text-sm">
            This template lists the month&apos;s tutes, but none are planned for {dueMonthLabel} yet
          </p>
        )}

        <div className="relative min-h-72 overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            {current ? (
              <motion.div
                key={current.studentKey}
                initial={reduce ? false : { opacity: 0, x: dir * 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, x: dir * -24 }}
                transition={tween("sheet")}
                className="grid gap-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <div className="min-w-0">
                    <p className="text-base font-medium">{current.fullName}</p>
                    <p className="text-muted-foreground text-sm">
                      {current.contactPhone ? (
                        <span className="text-foreground font-mono tabular-nums">
                          {formatPhoneDisplay(current.contactPhone)}
                        </span>
                      ) : (
                        <>
                          No WhatsApp number
                          {current.mobileNorm ? `, mobile ${formatPhoneDisplay(current.mobileNorm)}` : ""}
                        </>
                      )}
                      {current.contactPhoneChanged && ", new number"}
                      {current.primaryLabel && ` · ${current.primaryLabel}`}
                      {current.messageCount > 0 && ` · messaged ${current.messageCount} before`}
                    </p>
                  </div>
                  <span className="text-muted-foreground font-mono text-xs tabular-nums">
                    {safeIndex + 1} of {queue.length}
                  </span>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="grid content-start gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="queue-msg">Message</Label>
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button type="button" variant="ghost" size="sm" aria-label="Add an emoji">
                            <SmilePlusIcon /> Emoji
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent align="end" className="grid w-64 gap-2.5 p-2.5">
                          {EMOJI_GROUPS.map((g) => (
                            <div key={g.label} className="grid gap-1">
                              <p className="text-muted-foreground text-xs">{g.label}</p>
                              <div className="flex flex-wrap gap-1">
                                {g.emojis.map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    onClick={() => insertEmoji(em)}
                                    className="hover:bg-accent flex size-7 items-center justify-center rounded text-base transition-colors"
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ))}
                        </PopoverContent>
                      </Popover>
                    </div>
                    <Textarea
                      ref={textareaRef}
                      id="queue-msg"
                      value={messageText}
                      onChange={(e) => setCustomDraft({ key: draftKey, text: e.target.value })}
                      spellCheck={false}
                      className="h-60 resize-none text-sm leading-relaxed"
                    />
                  </div>
                  <div className="hidden content-start gap-2 md:grid">
                    <p className="text-sm">Preview</p>
                    <WhatsAppPreview
                      text={messageText}
                      recipientLabel={current.fullName}
                      className="max-h-60 overflow-y-auto"
                    />
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="done"
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={tween("sheet")}
                className="flex flex-col items-center gap-4 pt-14 text-center"
              >
                <Stamp label="All messaged" sub={className} animate={!reduce} />
                <p className="text-muted-foreground max-w-sm text-sm">
                  Turn on Include already messaged in Queue settings for a second round
                </p>
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  Close
                </Button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {current && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" disabled={safeIndex === 0} onClick={() => go(-1)}>
                <ChevronLeftIcon /> Back <Kbd className="max-sm:hidden">←</Kbd>
              </Button>
              <Button variant="ghost" size="sm" disabled={safeIndex >= queue.length - 1} onClick={() => go(1)}>
                Skip <Kbd className="max-sm:hidden">→</Kbd> <ChevronRightIcon />
              </Button>
              <MoreMenu label="More for this student">
                <DropdownMenuItem onSelect={() => void copyMessage()}>Copy message</DropdownMenuItem>
                {canEdit && (
                  <>
                    <DropdownMenuItem disabled={pending} onSelect={() => markStatus("excused")}>
                      Mark excused
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={pending} onSelect={() => markStatus("dropped")}>
                      Mark left class
                    </DropdownMenuItem>
                  </>
                )}
              </MoreMenu>
            </div>
            {current.contactPhone && (
              <StatefulButton onClick={openAndMarkSent} disabled={pending} doneLabel="Sent">
                {canEdit ? "Open WhatsApp and mark sent" : "Open WhatsApp"}
                <Kbd className="bg-primary-foreground/15 text-primary-foreground border-transparent max-sm:hidden">
                  Enter
                </Kbd>
              </StatefulButton>
            )}
          </div>
        )}
      </div>
    </StepSheet>
  );
}
