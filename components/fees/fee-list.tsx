"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  FileSpreadsheetIcon,
  FileUpIcon,
  Loader2Icon,
  MessageCircleIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { UploadMonthDialog } from "@/components/fees/upload-month-dialog";
import { rowStatus } from "@/components/fees/student-sheet";
import { StatusDot } from "@/components/fx/status-dot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { monthLabel } from "@/lib/core/month";
import { filterFeeRows, type FeeBucket } from "@/lib/fees/buckets";
import type { ComparedStudent } from "@/lib/fees/compare";
import { formatPhoneDisplay } from "@/lib/fees/phone";
import type { FeeClassItem } from "@/lib/fees/queries";
import { rowLayoutAllowed, tween, WINDOW_ROW_LIMIT } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type FeePatch = {
  studentKey: string;
  status: ComparedStudent["followupStatus"];
  label?: string;
  note?: string;
  messageCount?: number;
  lastMessagedAt?: string | null;
};

export const BUCKET_TITLE: Record<FeeBucket, string> = {
  to_message: "To message",
  new_number: "New WhatsApp number",
  messaged: "Messaged",
  promised: "Promised to pay",
  closed: "Excused or left",
  due_all: "Due",
  paid: "Paid again",
  new: "New this month",
};

/** The list's bucket, search and filters, and the rows they leave. */
export function useFeeFilters(rows: ComparedStudent[]) {
  const [bucket, setBucket] = useState<FeeBucket>("to_message");
  const [search, setSearch] = useState("");
  const [label, setLabel] = useState("__all__");
  const [institute, setInstitute] = useState("__all__");
  const [hideFree, setHideFree] = useState(false);
  const labels = useMemo(() => [...new Set(rows.map((r) => r.primaryLabel).filter(Boolean))].sort(), [rows]);
  const filtered = useMemo(
    () => filterFeeRows(rows, { bucket, search, label, institute, hideFree }),
    [rows, bucket, search, label, institute, hideFree],
  );
  return {
    bucket,
    setBucket,
    search,
    setSearch,
    label,
    setLabel,
    institute,
    setInstitute,
    hideFree,
    setHideFree,
    labels,
    filtered,
  };
}

export type FeeFilters = ReturnType<typeof useFeeFilters>;

/** Search, label, institute and free cards behind one Filter button; the ones in use show as chips. */
export function FeeFilterMenu({ filters: f, institutes }: { filters: FeeFilters; institutes: string[] }) {
  const chips = [
    f.search.trim() && { key: "search", label: `"${f.search.trim()}"`, clear: () => f.setSearch("") },
    f.label !== "__all__" && {
      key: "label",
      label: f.label === "__unlabeled__" ? "No label" : f.label,
      clear: () => f.setLabel("__all__"),
    },
    f.institute !== "__all__" && { key: "institute", label: f.institute, clear: () => f.setInstitute("__all__") },
    f.hideFree && { key: "free", label: "Free cards hidden", clear: () => f.setHideFree(false) },
  ].filter(Boolean) as { key: string; label: string; clear: () => void }[];

  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <Button
          key={c.key}
          variant="secondary"
          size="sm"
          className="h-7 rounded-full pr-2 text-xs"
          aria-label={`Remove filter ${c.label}`}
          onClick={c.clear}
        >
          {c.label} <XIcon className="size-3" />
        </Button>
      ))}
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline">
            <SlidersHorizontalIcon /> Filter
            {chips.length > 0 && <span className="text-muted-foreground font-mono text-xs">{chips.length}</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="grid w-72 gap-2">
          <div className="relative">
            <SearchIcon className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input
              type="search"
              value={f.search}
              onChange={(e) => f.setSearch(e.target.value)}
              placeholder="Search"
              className="pl-9"
              aria-label="Search name, Gmail, phone, label or district"
            />
          </div>
          {f.labels.length > 0 && (
            <Select value={f.label} onValueChange={f.setLabel}>
              <SelectTrigger className="w-full" aria-label="Label">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All labels</SelectItem>
                <SelectItem value="__unlabeled__">No label</SelectItem>
                {f.labels.map((l) => (
                  <SelectItem key={l} value={l}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {institutes.length > 1 && (
            <Select value={f.institute} onValueChange={f.setInstitute}>
              <SelectTrigger className="w-full" aria-label="Institute">
                <SelectValue />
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
          <label className="flex cursor-pointer items-center justify-between gap-2 px-1 py-1 text-sm">
            Hide free cards
            <Switch checked={f.hideFree} onCheckedChange={f.setHideFree} />
          </label>
          {chips.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => chips.forEach((c) => c.clear())}>
              Clear filters
            </Button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

const COLS = "md:grid-cols-[minmax(0,1fr)_10rem_11rem]";

/** The students in the chosen group. A row opens the student; the one icon opens WhatsApp. */
export function FeeList({
  rows,
  bucket,
  selectedKey,
  canMessage,
  busyKeys,
  onOpen,
  onWhatsApp,
}: {
  rows: ComparedStudent[];
  bucket: FeeBucket;
  selectedKey: string | null;
  /** A template exists, so a message can be written. */
  canMessage: boolean;
  busyKeys: ReadonlySet<string>;
  onOpen: (s: ComparedStudent) => void;
  onWhatsApp: (s: ComparedStudent) => void;
}) {
  const reduce = useReducedMotion();
  const layout = !reduce && rowLayoutAllowed(rows.length);
  const windowed = rows.length > WINDOW_ROW_LIMIT;

  return (
    <div className="bg-card overflow-hidden rounded-xl border">
      <div className={cn("text-muted-foreground hidden gap-x-4 border-b py-2.5 pr-16 pl-4 text-sm md:grid", COLS)}>
        <span>Student</span>
        <span>WhatsApp</span>
        <span>Status</span>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.ul
          key={bucket}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={tween("quick")}
          aria-label={BUCKET_TITLE[bucket]}
        >
          {rows.length === 0 && (
            <li className="text-muted-foreground px-4 py-10 text-center text-sm">
              {bucket === "to_message" ? "Everyone due has been messaged" : "No students here"}
            </li>
          )}
          <AnimatePresence initial={false}>
            {rows.map((s) => {
              const status = rowStatus(s);
              const sendable = s.kind === "due" && Boolean(s.contactPhone) && canMessage;
              const next = s.kind === "due" && s.followupStatus === "pending";
              return (
                <motion.li
                  key={`${s.kind}-${s.studentKey}`}
                  layout={layout ? "position" : false}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, x: 8 }}
                  transition={tween("move")}
                  className={cn(
                    "flex items-center gap-3 border-b px-4 py-2.5 last:border-b-0",
                    selectedKey === s.studentKey ? "bg-muted" : "hover:bg-muted/50",
                    windowed && "[contain-intrinsic-size:auto_56px] [content-visibility:auto]",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onOpen(s)}
                    className={cn(
                      "focus-visible:ring-ring/50 grid min-w-0 flex-1 grid-cols-1 items-center gap-x-4 gap-y-0.5 rounded-md text-left outline-none focus-visible:ring-[3px]",
                      COLS,
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{s.fullName}</span>
                      {s.district && <span className="text-muted-foreground block truncate text-sm">{s.district}</span>}
                    </span>
                    <span className="font-mono text-sm tabular-nums">
                      {s.contactPhone ? formatPhoneDisplay(s.contactPhone) : ""}
                    </span>
                    <StatusDot tone={status.tone} label={status.label} />
                  </button>
                  {sendable ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`WhatsApp ${s.fullName}`}
                      title="Open WhatsApp"
                      disabled={busyKeys.has(s.studentKey)}
                      onClick={() => onWhatsApp(s)}
                      className={cn("shrink-0", next ? "text-success hover:text-success" : "text-muted-foreground")}
                    >
                      {busyKeys.has(s.studentKey) ? <Loader2Icon className="animate-spin" /> : <MessageCircleIcon />}
                    </Button>
                  ) : (
                    <span className="size-9 shrink-0" aria-hidden />
                  )}
                </motion.li>
              );
            })}
          </AnimatePresence>
        </motion.ul>
      </AnimatePresence>
    </div>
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
  const upload = (text: string) =>
    canEdit ? (
      <UploadMonthDialog
        batches={batches}
        classes={classes}
        defaultBatchId={selectedBatchId}
        activeClassId={selectedClass?.id ?? null}
        defaultMonth={defaultUploadMonth}
        onImported={onImported}
      >
        <Button>
          <FileUpIcon /> {text}
        </Button>
      </UploadMonthDialog>
    ) : undefined;

  if (!selectedClass) {
    return (
      <EmptyState
        icon={FileSpreadsheetIcon}
        title="No paid list for this batch yet"
        description="Upload last month's and this month's paid lists. Each class is found from the file."
        action={upload("Upload a paid list")}
      />
    );
  }
  const only = selectedClass.months.length === 1 ? selectedClass.months[0] : null;
  return (
    <EmptyState
      icon={FileSpreadsheetIcon}
      title={`One more month to compare ${selectedClass.name}`}
      description={
        only
          ? `${monthLabel(only.month)} is saved with ${only.uniqueStudentCount} students. Upload the month before or after it`
          : "Pick two months above, or upload a paid list"
      }
      action={upload("Upload month")}
    />
  );
}
