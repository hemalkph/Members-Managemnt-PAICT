"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { FileSpreadsheetIcon, FileUpIcon } from "lucide-react";
import { toast } from "sonner";
import { MoreMenu } from "@/components/class-desk/more-menu";
import { TodoStrip } from "@/components/class-desk/todo-strip";
import { FeeHeader, type FeeNav } from "@/components/fees/fee-header";
import {
  BUCKET_TITLE,
  FeeCompareEmpty,
  FeeFilterMenu,
  FeeList,
  useFeeFilters,
  type FeePatch,
} from "@/components/fees/fee-list";
import { FeeSetupSheet } from "@/components/fees/fee-setup-sheet";
import { FlowBar } from "@/components/fees/flow-bar";
import { StudentSheet } from "@/components/fees/student-sheet";
import { UploadMonthDialog } from "@/components/fees/upload-month-dialog";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ReadOnlyNotice } from "@/components/read-only-notice";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { setFeeFollowupAction } from "@/lib/actions/fees";
import { inFlight } from "@/lib/core/in-flight";
import { monthLabel, shiftMonth } from "@/lib/core/month";
import { bucketCounts, feeTodos, flowSegments, type FeeBucket } from "@/lib/fees/buckets";
import { comparedRowsToCsv, type ComparedStudent, type FeeComparisonSummary } from "@/lib/fees/compare";
import type { FeeClassItem, FeeTemplateItem, ScheduledMonthTute } from "@/lib/fees/queries";
import { feeWhatsAppUrl, renderFeeMessage, templateUsesTutes } from "@/lib/fees/templates";
import { enterDelay, tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

// Large and rarely opened: load it the first time it is needed.
const WhatsAppQueueDialog = dynamic(
  () => import("@/components/fees/whatsapp-queue-dialog").then((m) => m.WhatsAppQueueDialog),
  { ssr: false },
);

export function FeeWorkspace({
  batches,
  classes,
  templates,
  scheduledTutes,
  selectedBatchId,
  selectedClassId,
  prevMonth,
  currMonth,
  defaultUploadMonth,
  initialRows,
  initialSummary,
  canEdit,
}: {
  batches: { id: string; name: string; isActive: boolean }[];
  classes: FeeClassItem[];
  templates: FeeTemplateItem[];
  scheduledTutes: ScheduledMonthTute[];
  selectedBatchId: string;
  selectedClassId: string | null;
  prevMonth: string | null;
  currMonth: string | null;
  defaultUploadMonth: string;
  initialRows: ComparedStudent[];
  initialSummary: FeeComparisonSummary;
  canEdit: boolean;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [rows, setRows] = useState<ComparedStudent[]>(initialRows);
  const [prevInitialRows, setPrevInitialRows] = useState(initialRows);
  if (initialRows !== prevInitialRows) {
    setPrevInitialRows(initialRows);
    setRows(initialRows);
  }

  const [setupOpen, setSetupOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  // Mounted from the first open on, so later closes still animate.
  const [queueUsed, setQueueUsed] = useState(false);
  if (queueOpen && !queueUsed) setQueueUsed(true);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [busyKeys, setBusyKeys] = useState<ReadonlySet<string>>(new Set());
  const [sendGuard] = useState(inFlight);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? null,
    [classes, selectedClassId],
  );
  // Rows and the sheet write with the default template; the send queue has its own choice.
  const activeTemplate = templates.find((t) => t.isDefault) ?? templates[0] ?? null;
  // Counted from local rows so a sent message moves the bar at once.
  const counts = useMemo(() => bucketCounts(rows), [rows]);
  const filters = useFeeFilters(rows);
  const openStudent = rows.find((r) => `${r.kind}-${r.studentKey}` === openKey) ?? null;

  const navigate = (params: FeeNav, options?: { refresh?: boolean }) => {
    const q = new URLSearchParams();
    const b = params.batch ?? selectedBatchId;
    const c = params.classId !== undefined ? params.classId : selectedClassId;
    const p = params.prev !== undefined ? params.prev : prevMonth;
    const cur = params.curr !== undefined ? params.curr : currMonth;
    if (b) q.set("batch", b);
    if (c) q.set("class", c);
    if (cur) q.set("curr", cur);
    if (p) q.set("prev", p);
    router.push(`/admin/fee-reminders?${q.toString()}`);
    if (options?.refresh) router.refresh();
  };

  // After an upload keep months in order: a month older than the class's latest opens as the previous month.
  const handleMonthImported = ({ batchId, classId, month }: { batchId: string; classId: string; month: string }) => {
    const targetClass = classes.find((c) => c.id === classId);
    const latestExisting = targetClass?.months[0]?.month ?? null;
    if (latestExisting && month < latestExisting) {
      navigate({ batch: batchId, classId, curr: latestExisting, prev: month }, { refresh: true });
    } else {
      navigate({ batch: batchId, classId, curr: month, prev: null }, { refresh: true });
    }
  };

  const patchRowLocal = (patch: FeePatch) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.studentKey !== patch.studentKey) return r;
        const customLabel = patch.label !== undefined ? patch.label : r.customLabel;
        const primaryLabel =
          customLabel ||
          r.exportLabel ||
          (r.concessionCard ? `${r.concessionCard[0].toUpperCase()}${r.concessionCard.slice(1)} card` : "") ||
          r.inferredFeeLabel ||
          "";
        return {
          ...r,
          followupStatus: patch.status,
          customLabel,
          primaryLabel,
          contactPhoneChanged:
            patch.status === "messaged" && patch.messageCount !== undefined ? false : r.contactPhoneChanged,
          previousMessagedPhone:
            patch.status === "messaged" && patch.messageCount !== undefined ? null : r.previousMessagedPhone,
          note: patch.note !== undefined ? patch.note : r.note,
          messageCount: patch.messageCount !== undefined ? patch.messageCount : r.messageCount,
          lastMessagedAt: patch.lastMessagedAt !== undefined ? patch.lastMessagedAt : r.lastMessagedAt,
        };
      }),
    );
  };

  const currMonthLabelStr = currMonth ? monthLabel(currMonth) : "This month";
  const prevMonthLabelStr = prevMonth ? monthLabel(prevMonth) : "Last month";
  const activeClassName = selectedClass?.name ?? "Class";

  const activeTuteMonth = currMonth ?? defaultUploadMonth;
  const currTutes = useMemo(
    () => scheduledTutes.filter((t) => t.month === activeTuteMonth).sort((a, b) => a.sortOrder - b.sortOrder),
    [scheduledTutes, activeTuteMonth],
  );
  const currMonthTutes = currTutes.map((t) => t.tuteName);
  const nextMonthTutes = useMemo(() => {
    const nextKey = shiftMonth(activeTuteMonth, 1);
    return scheduledTutes
      .filter((t) => t.month === nextKey)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((t) => t.tuteName);
  }, [scheduledTutes, activeTuteMonth]);
  const missingTutesForTemplate = Boolean(
    activeTemplate && templateUsesTutes(activeTemplate.body) && currMonthTutes.length === 0,
  );

  const renderMessageForStudent = (s: ComparedStudent) =>
    activeTemplate
      ? renderFeeMessage(activeTemplate.body, {
          fullName: s.fullName,
          className: activeClassName,
          monthLabel: currMonthLabelStr,
          prevMonthLabel: prevMonthLabelStr,
          amount: s.prevAmount ?? s.currAmount,
          institute: s.institute,
          label: s.primaryLabel,
          tutes: currMonthTutes,
          nextMonthTutes,
        })
      : "";

  // Opens the chat with the message filled in, then marks the student messaged.
  // One send per student at a time, so a double tap cannot count two messages.
  const sendWhatsAppOne = (s: ComparedStudent) =>
    sendGuard.run(s.studentKey, async () => {
      if (!s.contactPhone || !selectedClass || !currMonth) return;
      window.open(feeWhatsAppUrl(s.contactPhone, renderMessageForStudent(s)), "_blank", "noopener,noreferrer");
      if (!canEdit || s.kind !== "due") return;
      const key = s.studentKey;
      setBusyKeys((b) => new Set(b).add(key));
      // Moves out of To message at once; put back as it was if the save fails.
      patchRowLocal({ studentKey: key, status: "messaged" });
      const res = await setFeeFollowupAction({
        class_id: selectedClass.id,
        due_month: currMonth,
        student_key: s.studentKey,
        student_name: s.fullName,
        email_norm: s.emailNorm,
        whatsapp_norm: s.contactPhone,
        status: "messaged",
        template_id: activeTemplate?.id ?? null,
        increment_message: true,
      }).catch(() => null);
      setBusyKeys((b) => {
        const next = new Set(b);
        next.delete(key);
        return next;
      });
      if (!res?.ok) {
        setRows((prev) => prev.map((r) => (r.studentKey === key ? s : r)));
        toast.error(res ? res.error : "Could not mark as messaged. Check the connection and try again");
        return;
      }
      patchRowLocal({
        studentKey: s.studentKey,
        status: "messaged",
        messageCount: res.data?.messageCount,
        lastMessagedAt: res.data?.lastMessagedAt,
      });
    });

  const downloadCsv = () => {
    const csv = comparedRowsToCsv(filters.filtered, activeClassName, currMonthLabelStr);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeClassName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${currMonth ?? "due"}-fees.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const canQueue = canEdit && Boolean(activeTemplate) && counts.due_all > 0;
  const pick = (bucket: FeeBucket) => {
    filters.setBucket(bucket);
    setSheetOpen(false);
  };
  // "Message N students" opens the send queue, which walks the unmessaged and new numbers; the rest filter.
  const todos = feeTodos({
    counts,
    canEdit,
    onFilter: (b) => (b !== "promised" && canQueue ? setQueueOpen(true) : pick(b)),
  });
  const flow = flowSegments(counts, initialSummary.prevCount);

  const hasBothMonths = Boolean(
    selectedClass &&
    prevMonth &&
    currMonth &&
    selectedClass.months.some((m) => m.month === prevMonth) &&
    selectedClass.months.some((m) => m.month === currMonth),
  );

  const enter = (step: number) =>
    reduce
      ? {}
      : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: tween("move", enterDelay(step)) };

  const actions = (
    <>
      {canEdit && (
        <UploadMonthDialog
          batches={batches}
          classes={classes}
          defaultBatchId={selectedBatchId}
          activeClassId={selectedClassId}
          defaultMonth={defaultUploadMonth}
          onImported={handleMonthImported}
        >
          <Button>
            <FileUpIcon /> Upload month
          </Button>
        </UploadMonthDialog>
      )}
      <MoreMenu>
        <DropdownMenuItem onSelect={() => setSetupOpen(true)}>Setup</DropdownMenuItem>
        {canQueue && <DropdownMenuItem onSelect={() => setQueueOpen(true)}>Send reminders</DropdownMenuItem>}
        {hasBothMonths && (
          <DropdownMenuItem onSelect={downloadCsv} disabled={filters.filtered.length === 0}>
            Export this list ({filters.filtered.length})
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/admin/fee-reminders/renewals">Renewals</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/admin/class-ops">Manage classes</Link>
        </DropdownMenuItem>
      </MoreMenu>
    </>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fee reminders"
        description="Who paid last month but not this month, and whether they have been messaged"
      />

      {!canEdit && <ReadOnlyNotice />}

      {batches.length === 0 ? (
        <EmptyState
          icon={FileSpreadsheetIcon}
          title="No batches yet"
          description="Add an A/L batch in Batches & exams first"
        />
      ) : (
        <>
          <motion.div {...enter(0)}>
            <FeeHeader
              batches={batches}
              classes={classes}
              selectedClassId={selectedClassId}
              prevMonth={prevMonth}
              currMonth={currMonth}
              navigate={navigate}
              actions={actions}
            />
          </motion.div>

          {!selectedClass || !currMonth || !hasBothMonths ? (
            <FeeCompareEmpty
              batches={batches}
              classes={classes}
              selectedBatchId={selectedBatchId}
              selectedClass={selectedClass}
              defaultUploadMonth={defaultUploadMonth}
              canEdit={canEdit}
              onImported={handleMonthImported}
            />
          ) : (
            <>
              <motion.div {...enter(1)} className="grid gap-4 lg:grid-cols-3">
                <section className="bg-card rounded-xl border p-4 lg:col-span-2" aria-label="This month so far">
                  <FlowBar
                    parts={flow.parts}
                    total={flow.total}
                    prevLabel={monthLabel(prevMonth!, "short")}
                    currLabel={monthLabel(currMonth, "short")}
                    dueCount={counts.due_all}
                    newCount={counts.new}
                    active={filters.bucket}
                    onPick={pick}
                  />
                </section>
                <TodoStrip
                  items={todos}
                  doneText="Everyone due has been messaged"
                  className="bg-card rounded-xl border py-3"
                />
              </motion.div>

              <motion.div {...enter(2)} className="grid gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-medium">
                    {BUCKET_TITLE[filters.bucket]}{" "}
                    <span className="text-muted-foreground font-mono text-sm tabular-nums">
                      {filters.filtered.length}
                    </span>
                  </h2>
                  <FeeFilterMenu filters={filters} institutes={initialSummary.distinctInstitutes} />
                </div>
                <div
                  className={cn(
                    "grid grid-cols-1 gap-5",
                    sheetOpen && openStudent && "xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start",
                  )}
                >
                  <FeeList
                    rows={filters.filtered}
                    bucket={filters.bucket}
                    selectedKey={sheetOpen ? (openStudent?.studentKey ?? null) : null}
                    canMessage={Boolean(activeTemplate)}
                    busyKeys={busyKeys}
                    onOpen={(s) => {
                      setOpenKey(`${s.kind}-${s.studentKey}`);
                      setSheetOpen(true);
                    }}
                    onWhatsApp={(s) => void sendWhatsAppOne(s)}
                  />
                  <StudentSheet
                    student={openStudent}
                    open={sheetOpen && Boolean(openStudent)}
                    onOpenChange={setSheetOpen}
                    classId={selectedClass.id}
                    dueMonth={currMonth}
                    canEdit={canEdit}
                    canMessage={Boolean(activeTemplate)}
                    sending={Boolean(openStudent && busyKeys.has(openStudent.studentKey))}
                    onWhatsApp={(s) => void sendWhatsAppOne(s)}
                    onSaved={patchRowLocal}
                  />
                </div>
              </motion.div>
            </>
          )}

          <FeeSetupSheet
            open={setupOpen}
            onOpenChange={setSetupOpen}
            rows={rows}
            templates={templates}
            batches={batches}
            classes={classes}
            selectedBatchId={selectedBatchId}
            selectedClass={selectedClass}
            className={activeClassName}
            prevMonthLabelStr={prevMonthLabelStr}
            currMonthLabelStr={currMonthLabelStr}
            currTutes={currTutes}
            nextMonthTutes={nextMonthTutes}
            missingTutesForTemplate={missingTutesForTemplate}
            canEdit={canEdit}
            onImported={handleMonthImported}
          />
        </>
      )}

      {queueUsed && selectedClass && currMonth && (
        <WhatsAppQueueDialog
          open={queueOpen}
          onOpenChange={setQueueOpen}
          students={rows}
          templates={templates}
          initialTemplateId={activeTemplate?.id ?? ""}
          classId={selectedClass.id}
          className={selectedClass.name}
          dueMonth={currMonth}
          dueMonthLabel={currMonthLabelStr}
          prevMonthLabel={prevMonthLabelStr}
          currMonthTutes={currMonthTutes}
          nextMonthTutes={nextMonthTutes}
          canEdit={canEdit}
          onStudentUpdated={patchRowLocal}
        />
      )}
    </div>
  );
}
