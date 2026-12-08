"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { FileSpreadsheetIcon, RepeatIcon, SchoolIcon, SparklesIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { FeeHeader, type FeeNav } from "@/components/fees/fee-header";
import { FeeCompareEmpty, FeeList, type FeePatch } from "@/components/fees/fee-list";
import { FeeSetupSheet } from "@/components/fees/fee-setup-sheet";
import { FollowupDialog } from "@/components/fees/followup-dialog";
import { UploadMonthDialog } from "@/components/fees/upload-month-dialog";
import { PageHeader } from "@/components/page-header";
import { ReadOnlyNotice } from "@/components/read-only-notice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { monthLabel, shiftMonth } from "@/lib/core/month";
import { bucketCounts } from "@/lib/fees/buckets";
import type { ComparedStudent, FeeComparisonSummary } from "@/lib/fees/compare";
import type { FeeClassItem, FeeTemplateItem, ScheduledMonthTute } from "@/lib/fees/queries";
import { renderFeeMessage, templateUsesTutes } from "@/lib/fees/templates";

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
  const [rows, setRows] = useState<ComparedStudent[]>(initialRows);
  const [prevInitialRows, setPrevInitialRows] = useState(initialRows);
  if (initialRows !== prevInitialRows) {
    setPrevInitialRows(initialRows);
    setRows(initialRows);
  }

  const [activeTab, setActiveTab] = useState("compare");
  const defaultTemplateId = templates.find((t) => t.isDefault)?.id ?? templates[0]?.id ?? "";
  const [activeTemplateId, setActiveTemplateId] = useState(defaultTemplateId);
  const [queueOpen, setQueueOpen] = useState(false);
  // Mounted from the first open on, so later closes still animate.
  const [queueUsed, setQueueUsed] = useState(false);
  if (queueOpen && !queueUsed) setQueueUsed(true);
  const [editingFollowup, setEditingFollowup] = useState<ComparedStudent | null>(null);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? null,
    [classes, selectedClassId],
  );
  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === activeTemplateId) ?? templates[0] ?? null,
    [templates, activeTemplateId],
  );
  // Counted from local rows so a sent message shows at once in the numbers and pills.
  const counts = useMemo(() => bucketCounts(rows), [rows]);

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

  const currMonthLabelStr = currMonth ? monthLabel(currMonth) : "Current Month";
  const prevMonthLabelStr = prevMonth ? monthLabel(prevMonth) : "Previous Month";
  const activeClassName = selectedClass?.name ?? "Class";

  const activeTuteMonth = currMonth ?? defaultUploadMonth;
  const currMonthTutes = useMemo(
    () =>
      scheduledTutes
        .filter((t) => t.month === activeTuteMonth)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((t) => t.tuteName),
    [scheduledTutes, activeTuteMonth],
  );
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

  const renderMessageForStudent = (s: ComparedStudent) => {
    if (!activeTemplate) return "";
    return renderFeeMessage(activeTemplate.body, {
      fullName: s.fullName,
      className: activeClassName,
      monthLabel: currMonthLabelStr,
      prevMonthLabel: prevMonthLabelStr,
      amount: s.prevAmount ?? s.currAmount,
      institute: s.institute,
      label: s.primaryLabel,
      tutes: currMonthTutes,
      nextMonthTutes,
    });
  };

  const hasBothMonths = Boolean(
    selectedClass &&
    prevMonth &&
    currMonth &&
    selectedClass.months.some((m) => m.month === prevMonth) &&
    selectedClass.months.some((m) => m.month === currMonth),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fee reminders"
        description="Compare previous and current month paid lists class-by-class, automatically flag due students, and send customizable WhatsApp reminders with emojis."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/admin/fee-reminders/renewals">
                <RepeatIcon /> Renewals
              </Link>
            </Button>
            {canEdit && batches.length > 0 ? (
              <>
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/class-ops">
                    <SchoolIcon /> Manage classes
                  </Link>
                </Button>
                <UploadMonthDialog
                  batches={batches}
                  classes={classes}
                  defaultBatchId={selectedBatchId}
                  activeClassId={selectedClassId}
                  defaultMonth={defaultUploadMonth}
                  onImported={handleMonthImported}
                />
              </>
            ) : null}
          </>
        }
      />

      {!canEdit && <ReadOnlyNotice />}

      {batches.length === 0 ? (
        <EmptyState
          icon={FileSpreadsheetIcon}
          title="No batches yet"
          description="Create at least one A/L batch in Batches & exams before tracking monthly class fees."
        />
      ) : (
        <>
          <FeeHeader
            batches={batches}
            classes={classes}
            selectedBatchId={selectedBatchId}
            selectedClassId={selectedClassId}
            prevMonth={prevMonth}
            currMonth={currMonth}
            summary={initialSummary}
            counts={counts}
            navigate={navigate}
          />

          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
            <TabsList>
              <TabsTrigger value="compare">
                Due &amp; Comparison
                {counts.to_message > 0 && (
                  <Badge variant="destructive" className="ml-1 px-1.5 text-[10px]">
                    {counts.to_message}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="templates">
                <SparklesIcon className="size-3.5" /> WhatsApp Templates ({templates.length})
              </TabsTrigger>
              <TabsTrigger value="months">Uploaded Months ({selectedClass?.months.length ?? 0})</TabsTrigger>
            </TabsList>

            <TabsContent value="compare" className="space-y-4">
              {!selectedClass || !hasBothMonths ? (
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
                <FeeList
                  rows={rows}
                  counts={counts}
                  institutes={initialSummary.distinctInstitutes}
                  templates={templates}
                  activeTemplate={activeTemplate}
                  onTemplateChange={setActiveTemplateId}
                  onOpenQueue={() => setQueueOpen(true)}
                  renderMessage={renderMessageForStudent}
                  currMonthTutes={currMonthTutes}
                  missingTutesForTemplate={missingTutesForTemplate}
                  classId={selectedClass.id}
                  className={activeClassName}
                  currMonth={currMonth ?? ""}
                  prevMonthLabelStr={prevMonthLabelStr}
                  currMonthLabelStr={currMonthLabelStr}
                  canEdit={canEdit}
                  onPatch={patchRowLocal}
                  onEdit={setEditingFollowup}
                />
              )}
            </TabsContent>

            <FeeSetupSheet
              rows={rows}
              templates={templates}
              batches={batches}
              classes={classes}
              selectedBatchId={selectedBatchId}
              selectedClass={selectedClass}
              className={activeClassName}
              prevMonthLabelStr={prevMonthLabelStr}
              currMonthLabelStr={currMonthLabelStr}
              currMonthTutes={currMonthTutes}
              nextMonthTutes={nextMonthTutes}
              canEdit={canEdit}
              onImported={handleMonthImported}
            />
          </Tabs>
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

      {selectedClass && currMonth && (
        <FollowupDialog
          student={editingFollowup}
          classId={selectedClass.id}
          dueMonth={currMonth}
          open={Boolean(editingFollowup)}
          onOpenChange={(v) => {
            if (!v) setEditingFollowup(null);
          }}
          onSaved={patchRowLocal}
        />
      )}
    </div>
  );
}
