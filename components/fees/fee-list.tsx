"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import {
  BookOpenIcon,
  CheckCircle2Icon,
  CopyIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  FileUpIcon,
  Loader2Icon,
  MessageCircleIcon,
  PhoneOffIcon,
  SearchIcon,
  TagIcon,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { UploadMonthDialog } from "@/components/fees/upload-month-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { setFeeFollowupAction } from "@/lib/actions/fees";
import { formatDateTime } from "@/lib/core/format";
import { monthLabel } from "@/lib/core/month";
import { filterFeeRows, type FeeBucket } from "@/lib/fees/buckets";
import { comparedRowsToCsv, type ComparedStudent } from "@/lib/fees/compare";
import { formatPhoneDisplay } from "@/lib/fees/phone";
import type { FeeClassItem, FeeTemplateItem } from "@/lib/fees/queries";
import { isClosedFollowup } from "@/lib/fees/renewals";
import { feeWhatsAppUrl } from "@/lib/fees/templates";
import type { FeeFollowupStatus } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

const STATUS_META: Record<
  FeeFollowupStatus,
  { label: string; variant: "destructive" | "warning" | "secondary" | "outline" }
> = {
  pending: { label: "Due · Not messaged", variant: "destructive" },
  messaged: { label: "Due · Messaged", variant: "warning" },
  excused: { label: "Excused", variant: "secondary" },
  dropped: { label: "Left class", variant: "outline" },
  promised: { label: "Promised to pay", variant: "warning" },
  cant_afford: { label: "Can't afford", variant: "secondary" },
  moved_class: { label: "Moved class", variant: "outline" },
};

export type FeePatch = {
  studentKey: string;
  status: FeeFollowupStatus;
  label?: string;
  note?: string;
  messageCount?: number;
  lastMessagedAt?: string | null;
};

/** The compared students: message bar, tutes line, filters and the table with each row's actions. */
export function FeeList({
  rows,
  counts,
  institutes,
  templates,
  activeTemplate,
  onTemplateChange,
  onOpenQueue,
  renderMessage,
  currMonthTutes,
  missingTutesForTemplate,
  classId,
  className: activeClassName,
  currMonth,
  prevMonthLabelStr,
  currMonthLabelStr,
  canEdit,
  onPatch,
  onEdit,
}: {
  rows: ComparedStudent[];
  counts: Record<FeeBucket, number>;
  institutes: string[];
  templates: FeeTemplateItem[];
  activeTemplate: FeeTemplateItem | null;
  onTemplateChange: (id: string) => void;
  onOpenQueue: () => void;
  renderMessage: (s: ComparedStudent) => string;
  currMonthTutes: string[];
  missingTutesForTemplate: boolean;
  classId: string;
  className: string;
  currMonth: string;
  prevMonthLabelStr: string;
  currMonthLabelStr: string;
  canEdit: boolean;
  onPatch: (patch: FeePatch) => void;
  onEdit: (s: ComparedStudent) => void;
}) {
  const tableCaptionId = useId();
  const [bucket, setBucket] = useState<FeeBucket>("due_all");
  const [search, setSearch] = useState("");
  const [labelFilter, setLabelFilter] = useState("__all__");
  const [instituteFilter, setInstituteFilter] = useState("__all__");
  const [hideFreeCard, setHideFreeCard] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const distinctLabels = useMemo(() => [...new Set(rows.map((r) => r.primaryLabel).filter(Boolean))].sort(), [rows]);
  const filteredRows = useMemo(
    () =>
      filterFeeRows(rows, {
        bucket,
        search,
        label: labelFilter,
        institute: instituteFilter,
        hideFree: hideFreeCard,
      }),
    [rows, bucket, search, hideFreeCard, labelFilter, instituteFilter],
  );

  const sendWhatsAppOne = async (s: ComparedStudent) => {
    if (!s.contactPhone) return;
    window.open(feeWhatsAppUrl(s.contactPhone, renderMessage(s)), "_blank", "noopener,noreferrer");

    if (!canEdit || s.kind !== "due") return;
    setBusyKey(s.studentKey);
    const res = await setFeeFollowupAction({
      class_id: classId,
      due_month: currMonth,
      student_key: s.studentKey,
      student_name: s.fullName,
      email_norm: s.emailNorm,
      whatsapp_norm: s.contactPhone,
      status: "messaged",
      template_id: activeTemplate?.id ?? null,
      increment_message: true,
    });
    setBusyKey(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    onPatch({
      studentKey: s.studentKey,
      status: "messaged",
      messageCount: res.data?.messageCount,
      lastMessagedAt: res.data?.lastMessagedAt,
    });
  };

  const copyMessageForStudent = async (s: ComparedStudent) => {
    try {
      await navigator.clipboard.writeText(renderMessage(s));
      toast.success(`Copied message for ${s.fullName}`);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  const downloadCsv = () => {
    const csv = comparedRowsToCsv(filteredRows, activeClassName, currMonthLabelStr);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeClassName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${currMonth}-fees.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      {/* Action bar: Template selector + Guided WhatsApp Queue + Export CSV */}
      <div className="bg-card flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground text-xs font-medium">WhatsApp message:</span>
          <Select value={activeTemplate?.id ?? ""} onValueChange={onTemplateChange}>
            <SelectTrigger className="h-8 w-[230px] text-xs">
              <SelectValue placeholder="Choose template" />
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

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={downloadCsv} disabled={filteredRows.length === 0}>
            <DownloadIcon /> Export CSV ({filteredRows.length})
          </Button>
          <Button
            size="sm"
            className="bg-[#0f7a6e] text-white hover:bg-[#0c675d]"
            disabled={counts.due_all === 0 || !activeTemplate}
            onClick={onOpenQueue}
          >
            <MessageCircleIcon />
            Send WhatsApp Queue ({counts.to_message + counts.new_number} left)
          </Button>
        </div>
      </div>

      {/* Compact strip showing active month's scheduled tutes for {tutes} / {tutes_list} */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs",
          missingTutesForTemplate
            ? "border-amber-500/40 bg-warning/15 text-amber-800 dark:text-amber-300"
            : "bg-muted/30",
        )}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <BookOpenIcon className="size-3.5 shrink-0" />
          <span className="font-medium">{currMonthLabelStr} tutes:</span>
          {currMonthTutes.length > 0 ? (
            currMonthTutes.map((name) => (
              <Badge key={name} variant="secondary" className="font-normal">
                📘 {name}
              </Badge>
            ))
          ) : (
            <span className={missingTutesForTemplate ? "" : "text-muted-foreground"}>
              {missingTutesForTemplate
                ? "Active template uses {tutes}, but none are added for this month yet."
                : "None scheduled yet (optional — fills {tutes} & {tutes_list} in reminders)."}
            </span>
          )}
        </div>
        <Button asChild variant="outline" size="sm" className="h-7 px-2.5 text-xs">
          <Link href="/admin/class-ops?tab=plan">{currMonthTutes.length > 0 ? "Manage tutes" : "+ Add tutes"}</Link>
        </Button>
      </div>

      {/* Filter pills + search + label/institute filters */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter students by payment status">
          {(
            [
              ["to_message", `Unmessaged Due (${counts.to_message})`],
              ...(counts.new_number > 0
                ? ([["new_number", `New WhatsApp # (${counts.new_number})`]] as [FeeBucket, string][])
                : []),
              ["messaged", `Messaged (${counts.messaged})`],
              ...(counts.promised > 0
                ? ([["promised", `Promised (${counts.promised})`]] as [FeeBucket, string][])
                : []),
              ["due_all", `All Due (${counts.due_all})`],
              ["paid", `Paid Both (${counts.paid})`],
              ["new", `New / Current Only (${counts.new})`],
              ["closed", `Excused / Left (${counts.closed})`],
            ] as [FeeBucket, string][]
          ).map(([k, label]) => (
            <Button
              key={k}
              size="sm"
              variant={bucket === k ? "default" : "outline"}
              className="h-7 text-xs"
              onClick={() => setBucket(k)}
            >
              {label}
            </Button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, Gmail, phone, label, district..."
              className="h-8 pl-8 text-xs"
            />
          </div>

          {distinctLabels.length > 0 && (
            <Select value={labelFilter} onValueChange={setLabelFilter}>
              <SelectTrigger className="h-8 w-[170px] text-xs">
                <SelectValue placeholder="All labels" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All labels</SelectItem>
                <SelectItem value="__unlabeled__">No label</SelectItem>
                {distinctLabels.map((l) => (
                  <SelectItem key={l} value={l}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {institutes.length > 1 && (
            <Select value={instituteFilter} onValueChange={setInstituteFilter}>
              <SelectTrigger className="h-8 w-[160px] text-xs">
                <SelectValue placeholder="All institutes" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All institutes</SelectItem>
                {institutes.map((inst) => (
                  <SelectItem key={inst} value={inst}>
                    {inst}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <label className="flex cursor-pointer items-center gap-1.5 text-xs">
            <Switch checked={hideFreeCard} onCheckedChange={setHideFreeCard} />
            Hide Free card
          </label>
        </div>
      </div>

      {/* Accessible Responsive Student Table */}
      {filteredRows.length === 0 ? (
        <EmptyState
          icon={CheckCircle2Icon}
          title="No students match this filter"
          description="Try switching status tabs or clearing your search."
        />
      ) : (
        <Card className="overflow-hidden py-0">
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={tableCaptionId}
            className="fee-table-wrap focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none"
          >
            <table className="text-sm">
              <caption id={tableCaptionId} className="sr-only">
                {activeClassName} fee comparison between {prevMonthLabelStr} and {currMonthLabelStr}
              </caption>
              <thead className="bg-muted text-muted-foreground border-b text-[11px] tracking-wide uppercase">
                <tr>
                  <th scope="col" className="border-b px-3.5 py-2.5 text-left font-semibold">
                    Student
                  </th>
                  <th scope="col" className="border-b px-3 py-2.5 text-left font-semibold">
                    WhatsApp
                  </th>
                  <th scope="col" className="border-b px-3 py-2.5 text-left font-semibold">
                    Labels
                  </th>
                  <th scope="col" className="border-b px-3 py-2.5 text-left font-semibold">
                    Status
                  </th>
                  <th scope="col" className="border-b px-3.5 py-2.5 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((s) => {
                  const statusMeta = s.kind === "due" ? STATUS_META[s.followupStatus] : null;
                  return (
                    <tr
                      key={`${s.kind}-${s.studentKey}`}
                      className={cn(
                        "hover:bg-muted/35 transition-colors",
                        s.kind === "due" && s.followupStatus === "pending" && "bg-destructive/[0.025]",
                        s.kind === "due" && isClosedFollowup(s.followupStatus) && "opacity-65",
                      )}
                    >
                      <th scope="row" className="border-b px-3.5 py-2.5 text-left font-normal align-top">
                        <p className="font-medium leading-snug">{s.fullName}</p>
                        <p className="text-muted-foreground truncate text-xs">{s.email || "—"}</p>
                        {s.currentEmail && (
                          <p className="text-xs text-emerald-700 dark:text-emerald-400">
                            Phone match · new Gmail: {s.currentEmail}
                          </p>
                        )}
                        {(s.institute || s.district) && (
                          <p className="text-muted-foreground text-[11px]">
                            {[s.institute, s.district].filter(Boolean).join(" · ")}
                          </p>
                        )}
                      </th>

                      <td
                        style={{ "--col-label": '"WhatsApp"' } as React.CSSProperties}
                        className="border-b px-3 py-2.5 align-top whitespace-nowrap tabular-nums"
                      >
                        {s.contactPhone ? (
                          <div className="space-y-0.5">
                            <span className="font-medium">{formatPhoneDisplay(s.contactPhone)}</span>
                            {s.contactPhoneChanged && (
                              <Badge
                                variant="warning"
                                className="block w-fit text-[10px]"
                                title={
                                  s.previousMessagedPhone
                                    ? `Previously messaged on ${formatPhoneDisplay(s.previousMessagedPhone)}`
                                    : "Updated WhatsApp number"
                                }
                              >
                                New WhatsApp #
                              </Badge>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
                              <PhoneOffIcon className="size-3.5" /> No WhatsApp
                            </span>
                            {s.mobileNorm && (
                              <span className="text-muted-foreground block text-[11px]">
                                Mobile: {formatPhoneDisplay(s.mobileNorm)}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td
                        style={{ "--col-label": '"Labels"' } as React.CSSProperties}
                        className="border-b px-3 py-2.5 align-top"
                      >
                        <div className="flex flex-wrap items-center gap-1">
                          {s.primaryLabel && <Badge variant="outline">{s.primaryLabel}</Badge>}
                          {s.exportLabel && s.exportLabel !== s.primaryLabel && (
                            <Badge variant="secondary">{s.exportLabel}</Badge>
                          )}
                          {s.prevAmount !== null && s.kind === "due" && (
                            <span className="text-muted-foreground text-xs tabular-nums">
                              Rs. {s.prevAmount.toLocaleString("en-LK")}
                            </span>
                          )}
                          {s.currAmount !== null && s.kind !== "due" && (
                            <span className="text-muted-foreground text-xs tabular-nums">
                              Rs. {s.currAmount.toLocaleString("en-LK")}
                            </span>
                          )}
                        </div>
                        {s.note && (
                          <p className="text-muted-foreground mt-1 max-w-[240px] truncate text-xs" title={s.note}>
                            Note: {s.note}
                          </p>
                        )}
                      </td>

                      <td
                        style={{ "--col-label": '"Status"' } as React.CSSProperties}
                        className="border-b px-3 py-2.5 align-top"
                      >
                        {s.kind === "due" && statusMeta ? (
                          <div className="space-y-1">
                            <Badge variant={statusMeta.variant}>
                              {statusMeta.label}
                              {s.messageCount > 0 ? ` ×${s.messageCount}` : ""}
                            </Badge>
                            {s.lastMessagedAt && (
                              <p className="text-muted-foreground text-[11px]">
                                {formatDateTime(s.lastMessagedAt)}
                                {s.lastMessagedByName ? ` · ${s.lastMessagedByName.split(" ")[0]}` : ""}
                              </p>
                            )}
                          </div>
                        ) : s.kind === "paid" ? (
                          <div className="space-y-1">
                            <Badge variant="success">Paid both months</Badge>
                            {s.matchKind === "phone" && (
                              <Badge variant="outline" className="block w-fit text-[10px]">
                                Matched by phone
                              </Badge>
                            )}
                            {s.matchKind === "name" && (
                              <Badge variant="outline" className="block w-fit text-[10px]">
                                Matched by name
                              </Badge>
                            )}
                          </div>
                        ) : (
                          <Badge variant="secondary">{s.isNewStudent ? "New student" : "Paid this month"}</Badge>
                        )}
                      </td>

                      <td
                        style={{ "--col-label": '"Actions"' } as React.CSSProperties}
                        className="border-b px-3.5 py-2.5 align-top text-right whitespace-nowrap"
                      >
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {s.kind === "due" && s.contactPhone && activeTemplate && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={busyKey === s.studentKey}
                              onClick={() => void sendWhatsAppOne(s)}
                              className="h-7 bg-[#0f7a6e] px-2.5 text-xs text-white hover:bg-[#0c675d]"
                            >
                              {busyKey === s.studentKey ? (
                                <Loader2Icon className="animate-spin" />
                              ) : (
                                <MessageCircleIcon />
                              )}
                              WhatsApp
                            </Button>
                          )}
                          {s.kind === "due" && activeTemplate && (
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="size-7"
                              title="Copy personalized message"
                              aria-label={`Copy message for ${s.fullName}`}
                              onClick={() => void copyMessageForStudent(s)}
                            >
                              <CopyIcon className="size-3.5" />
                            </Button>
                          )}
                          {s.kind === "due" && canEdit && (
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="size-7"
                              title="Edit status, label or note"
                              aria-label={`Edit follow-up for ${s.fullName}`}
                              onClick={() => onEdit(s)}
                            >
                              <TagIcon className="size-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

/** Shown in place of the list until the class has two months to compare. */
export function FeeCompareEmpty({
  batches,
  classes,
  selectedBatchId,
  selectedClass,
  defaultUploadMonth,
  canEdit,
  onImported,
}: {
  batches: { id: string; name: string; isActive: boolean }[];
  classes: FeeClassItem[];
  selectedBatchId: string;
  selectedClass: FeeClassItem | null;
  defaultUploadMonth: string;
  canEdit: boolean;
  onImported: (v: { batchId: string; classId: string; month: string }) => void;
}) {
  return !selectedClass ? (
    <EmptyState
      icon={FileSpreadsheetIcon}
      title="No class uploaded for this batch yet"
      description="Upload your previous month and current month Excel or CSV paid lists — classes are auto-detected and kept separate."
      action={
        canEdit ? (
          <UploadMonthDialog
            batches={batches}
            classes={classes}
            defaultBatchId={selectedBatchId}
            activeClassId={null}
            defaultMonth={defaultUploadMonth}
            onImported={onImported}
          >
            <Button>
              <FileUpIcon /> Upload first paid list
            </Button>
          </UploadMonthDialog>
        ) : undefined
      }
    />
  ) : (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {selectedClass.months.length === 0
            ? `Upload two months for ${selectedClass.name}`
            : `Upload a second month to compare ${selectedClass.name}`}
        </CardTitle>
        <CardDescription>
          {selectedClass.months.length === 1
            ? `${monthLabel(selectedClass.months[0].month)} is saved (${selectedClass.months[0].uniqueStudentCount} students). Upload the other month now to automatically flag students who haven't paid yet.`
            : "Pick both a previous month and a current month above, or upload your Excel / CSV sheets."}
        </CardDescription>
      </CardHeader>
      {canEdit && (
        <CardContent>
          <UploadMonthDialog
            batches={batches}
            classes={classes}
            defaultBatchId={selectedBatchId}
            activeClassId={selectedClass.id}
            defaultMonth={defaultUploadMonth}
            onImported={onImported}
          />
        </CardContent>
      )}
    </Card>
  );
}
