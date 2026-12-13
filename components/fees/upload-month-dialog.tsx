"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AlertTriangleIcon, FileUpIcon, InfoIcon, SearchIcon, XIcon } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { FileUpload } from "@/components/aceternity/file-upload";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { importFeeMonthAction } from "@/lib/actions/fees";
import { monthLabel } from "@/lib/core/month";
import {
  LEFT_OUT_LABEL,
  matchesStudentSearch,
  pickedStudents,
  formatExcludedSummary,
  parseStudentCsv,
  parseStudentXlsx,
  type DetectedClassGroup,
  type ParsedUploadFile,
} from "@/lib/fees/parse-sheet";
import { formatPhoneDisplay, pickContactPhone } from "@/lib/fees/phone";
import type { FeeClassItem } from "@/lib/fees/queries";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

type GroupMapping = {
  include: boolean;
  /** Existing fee_class ID, or "__new__" to create a new class inside the selected batch. */
  target: string;
  newName: string;
  /** student_keys ticked to save: every paid student to start, no left-out ones. */
  picked: Set<string>;
  /** Search text for this class's student list. */
  query: string;
};

function buildMonthOptions(baseMonth: string): string[] {
  const [y, m] = baseMonth.split("-").map(Number);
  const out: string[] = [];
  for (let delta = 1; delta >= -18; delta--) {
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

function guessMonthKey(currentMonthKey: string, hintedMonthNumber: number | null): string {
  if (!hintedMonthNumber) return currentMonthKey;
  const [cy, cm] = currentMonthKey.split("-").map(Number);
  // Pick the closest year (same year, or previous year if e.g. current is Jan and sheet is Dec).
  let year = cy;
  if (hintedMonthNumber - cm > 4) year = cy - 1;
  else if (cm - hintedMonthNumber > 8) year = cy + 1;
  return `${year}-${String(hintedMonthNumber).padStart(2, "0")}`;
}

function matchBatchId(
  batches: { id: string; name: string }[],
  batchHint: string | null,
  fallbackBatchId: string,
): string {
  if (batchHint) {
    const h = batchHint.trim().toLowerCase();
    const exact = batches.find((b) => b.name.trim().toLowerCase() === h);
    if (exact) return exact.id;
    const yearMatch = h.match(/\b(20\d{2})\b/)?.[1];
    if (yearMatch) {
      const partial = batches.find((b) => b.name.includes(yearMatch));
      if (partial) return partial.id;
    }
  }
  return fallbackBatchId || batches[0]?.id || "";
}

function initialMappings(
  groups: DetectedClassGroup[],
  batchClasses: FeeClassItem[],
  activeClassId: string | null,
): GroupMapping[] {
  return groups.map((g) => ({
    ...initialTarget(g, batchClasses, activeClassId),
    picked: new Set(g.students.map((s) => s.student_key)),
    query: "",
  }));
}

function initialTarget(
  g: DetectedClassGroup,
  batchClasses: FeeClassItem[],
  activeClassId: string | null,
): Omit<GroupMapping, "picked" | "query"> {
  // A class with only left-out students starts unticked.
  const include = g.students.length > 0;
  const detected = g.detectedName.trim();
  if (!detected) {
    // Export had no Classes column -> map to active class if available.
    return {
      include,
      target: activeClassId && batchClasses.some((c) => c.id === activeClassId) ? activeClassId : "__new__",
      newName: "",
    };
  }
  const existing = batchClasses.find((c) => c.name.trim().toLowerCase() === detected.toLowerCase());
  if (existing) {
    return { include, target: existing.id, newName: detected };
  }
  // Never blindly overwrite a differently named active class — create its own isolated class instead!
  return { include, target: "__new__", newName: detected };
}

export function UploadMonthDialog({
  batches,
  classes,
  defaultBatchId,
  activeClassId,
  defaultMonth,
  onImported,
  children,
}: {
  batches: { id: string; name: string; isActive: boolean }[];
  classes: FeeClassItem[];
  defaultBatchId: string;
  activeClassId: string | null;
  defaultMonth: string;
  onImported?: (result: { batchId: string; classId: string; month: string }) => void;
  children?: React.ReactNode;
}) {
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [batchId, setBatchId] = useState(defaultBatchId || batches[0]?.id || "");
  const [month, setMonth] = useState(defaultMonth);
  const [parsed, setParsed] = useState<ParsedUploadFile | null>(null);
  const [mappings, setMappings] = useState<GroupMapping[]>([]);
  const [reading, setReading] = useState(false);
  const [picked, setPicked] = useState<{ name: string; size: number } | null>(null);
  const [saving, setSaving] = useState(false);

  const monthOptions = useMemo(() => {
    const list = buildMonthOptions(defaultMonth);
    if (!list.includes(month)) list.unshift(month);
    return list;
  }, [defaultMonth, month]);

  const batchClasses = useMemo(() => classes.filter((c) => c.batchId === batchId), [classes, batchId]);
  const activeClass = useMemo(() => classes.find((c) => c.id === activeClassId) ?? null, [classes, activeClassId]);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      const b = defaultBatchId || batches[0]?.id || "";
      setBatchId(b);
      setMonth(defaultMonth);
      setParsed(null);
      setPicked(null);
      setMappings([]);
    }
  };

  const handleBatchChange = (nextBatchId: string) => {
    setBatchId(nextBatchId);
    if (parsed) {
      const nextClasses = classes.filter((c) => c.batchId === nextBatchId);
      // Keep the ticked students, only the target classes change.
      setMappings((prev) =>
        initialMappings(parsed.groups, nextClasses, activeClassId).map((m, i) =>
          prev[i] ? { ...m, include: prev[i].include, picked: prev[i].picked, query: prev[i].query } : m,
        ),
      );
    }
  };

  const chooseFile = async (f: File) => {
    if (f.size > MAX_FILE_BYTES) {
      toast.error("The file is larger than 10 MB");
      return;
    }

    setReading(true);
    try {
      const result = /\.xlsx$/i.test(f.name)
        ? await parseStudentXlsx(await f.arrayBuffer(), f.name)
        : parseStudentCsv(await f.text(), f.name);

      const guessedBatch = matchBatchId(batches, result.batchHint, batchId);
      const guessedMonth = guessMonthKey(defaultMonth, result.monthNumberHint);
      const nextBatchClasses = classes.filter((c) => c.batchId === guessedBatch);

      setBatchId(guessedBatch);
      setMonth(guessedMonth);
      setParsed(result);
      setPicked({ name: f.name, size: f.size });
      setMappings(initialMappings(result.groups, nextBatchClasses, activeClassId));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not read this file.");
    } finally {
      setReading(false);
    }
  };

  const updateMapping = (idx: number, patch: Partial<GroupMapping>) => {
    setMappings((prev) => prev.map((m, i) => (i === idx ? { ...m, ...patch } : m)));
  };

  /** Tick or untick some students of one class. */
  const tickStudents = (idx: number, keys: string[], on: boolean) => {
    setMappings((prev) =>
      prev.map((m, i) => {
        if (i !== idx) return m;
        const picked = new Set(m.picked);
        for (const k of keys) {
          if (on) picked.add(k);
          else picked.delete(k);
        }
        return { ...m, picked, include: on ? true : m.include };
      }),
    );
  };

  // Detect any target-class collisions (non-overlap guard!).
  const selectedEntries = useMemo(() => {
    if (!parsed) return [];
    return parsed.groups
      .map((group, idx) => ({ group, mapping: mappings[idx], idx }))
      .filter((x) => x.mapping?.include)
      .map((x) => ({ ...x, pick: pickedStudents(x.group, x.mapping.picked) }))
      .filter((x) => x.pick.students.length > 0);
  }, [parsed, mappings]);

  const conflictReason = useMemo(() => {
    const seen = new Set<string>();
    for (const { mapping } of selectedEntries) {
      if (mapping.target === "__new__") {
        const clean = mapping.newName.trim().toLowerCase();
        if (clean.length < 2) return "Enter a class name (at least 2 characters) for every new class.";
        const existing = batchClasses.find((c) => c.name.trim().toLowerCase() === clean);
        const key = existing ? `id:${existing.id}` : `new:${clean}`;
        if (seen.has(key)) {
          return "Two selected classes map to the same target class. Map each class separately so student lists do not overlap.";
        }
        seen.add(key);
      } else {
        const key = `id:${mapping.target}`;
        if (seen.has(key)) {
          return "Two selected classes map to the same target class. Map each class separately so student lists do not overlap.";
        }
        seen.add(key);
      }
    }
    return null;
  }, [selectedEntries, batchClasses]);

  // Warn if a user opened Upload from Class A, and the uploaded file's class looks like Class B.
  const activeMismatchNotice = useMemo(() => {
    if (!parsed || !activeClass || parsed.groups.length !== 1) return null;
    const detected = parsed.groups[0].detectedName.trim();
    if (!detected) return null;
    if (detected.toLowerCase() === activeClass.name.trim().toLowerCase()) return null;
    return `This file looks like "${detected}", not "${activeClass.name}". We kept it separate so "${activeClass.name}" is not overwritten.`;
  }, [parsed, activeClass]);

  const runImport = async (): Promise<boolean> => {
    if (!parsed || selectedEntries.length === 0 || conflictReason) return false;
    setSaving(true);
    {
      const res = await importFeeMonthAction({
        batch_id: batchId,
        month,
        file_name: parsed.fileName,
        groups: selectedEntries.map(({ mapping, pick }) => ({
          class_id: mapping.target === "__new__" ? "" : mapping.target,
          new_class_name: mapping.target === "__new__" ? mapping.newName.trim() : "",
          raw_row_count: pick.rawRowCount,
          duplicates_merged: pick.duplicatesMerged,
          rows: pick.students.map((s) => ({
            student_key: s.student_key,
            full_name: s.full_name,
            email_norm: s.email_norm,
            raw_email: s.raw_email,
            whatsapp_norm: s.whatsapp_norm,
            raw_whatsapp: s.raw_whatsapp,
            mobile_norm: s.mobile_norm,
            raw_mobile: s.raw_mobile,
            institute: s.institute,
            district: s.district,
            is_new_student: s.is_new_student,
            amount: s.amount,
            export_label: s.export_label,
            raw_classes: s.raw_classes,
          })),
        })),
      }).catch(() => null);
      setSaving(false);
      if (!res?.ok) {
        toast.error(res ? res.error : "Could not save. Check the connection and try again");
        return false;
      }
      toast.success(res.message);
      setOpen(false);
      if (res.data?.primaryClassId && onImported) {
        onImported({ batchId, classId: res.data.primaryClassId, month });
      }
      router.refresh();
      return true;
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {children ?? (
          <Button>
            <FileUpIcon /> Upload month
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Upload a month&apos;s paid list</DialogTitle>
          <DialogDescription>
            A Paid Students or Enrollment export. Each class in the file is found and kept apart. Rows that were not paid
            are left out, and you can tick any student in or out before saving
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Batch & Month pickers */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="upload-batch">Batch</Label>
              <Select value={batchId} onValueChange={handleBatchChange}>
                <SelectTrigger id="upload-batch">
                  <SelectValue placeholder="Choose a batch" />
                </SelectTrigger>
                <SelectContent>
                  {batches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="upload-month">Paid month</Label>
              <Select value={month} onValueChange={setMonth}>
                <SelectTrigger id="upload-month">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {monthOptions.map((m) => (
                    <SelectItem key={m} value={m}>
                      {monthLabel(m)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-2">
            <FileUpload
              accept=".csv,.xlsx"
              onFile={(f) => void chooseFile(f)}
              file={picked}
              disabled={reading}
              label={reading ? "Reading the file" : "Drop the paid list here, or choose it"}
              hint="Excel or CSV, up to 10 MB"
            />
            {parsed && (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={tween("move")}
                className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-sm"
              >
                <span>
                  <span className="text-foreground font-mono tabular-nums">
                    {parsed.groups.reduce((n, g) => n + g.students.length, 0)}
                  </span>{" "}
                  students read
                  {parsed.excludedRows.total > 0 && (
                    <>
                      {" · "}
                      <span className="font-mono tabular-nums">{parsed.excludedRows.total}</span> left out (
                      {formatExcludedSummary(parsed.excludedRows)})
                    </>
                  )}
                  {parsed.groups.length > 1 && ` · ${parsed.groups.length} classes in one file`}
                  {parsed.sheetName && ` · sheet ${parsed.sheetName}`}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setParsed(null);
                    setPicked(null);
                    setMappings([]);
                  }}
                >
                  <XIcon /> Clear
                </Button>
              </motion.p>
            )}
          </div>

          {activeMismatchNotice && (
            <div className="bg-warning/15 flex items-start gap-2 rounded-lg p-3 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
              <span>{activeMismatchNotice}</span>
            </div>
          )}

          {parsed?.warnings.map((w) => (
            <div key={w} className="bg-muted flex items-start gap-2 rounded-lg p-3 text-xs">
              <InfoIcon className="mt-0.5 size-4 shrink-0" />
              <span>{w}</span>
            </div>
          ))}

          {/* Detected class groups (hybrid single or multi-class mapping) */}
          {parsed && parsed.groups.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">
                  Detected class{parsed.groups.length === 1 ? "" : "es"} ({selectedEntries.length} selected)
                </p>
                <p className="text-muted-foreground text-xs">Each class saves to its own isolated monthly list.</p>
              </div>

              {parsed.groups.map((group, idx) => {
                const map = mappings[idx];
                if (!map) return null;
                const existingTarget = batchClasses.find((c) => c.id === map.target);
                const alreadyHasMonth = existingTarget?.months.some((m) => m.month === month);

                return (
                  <div
                    key={`${group.detectedName || "default"}-${idx}`}
                    className={cn("space-y-3 rounded-xl border p-3.5 transition-opacity", !map.include && "opacity-55")}
                  >
                    <div className="flex items-start gap-2.5">
                      <Checkbox
                        id={`grp-${idx}`}
                        checked={map.include}
                        onCheckedChange={(v) => updateMapping(idx, { include: Boolean(v) })}
                        className="mt-0.5"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label htmlFor={`grp-${idx}`} className="cursor-pointer text-sm font-semibold">
                            {group.detectedName || "Unnamed class in file"}
                          </label>
                          <Badge variant="success">{group.students.length} unique paid students</Badge>
                          {group.excludedRows.total > 0 && (
                            <Badge
                              variant="outline"
                              title={
                                group.excludedRows.sampleNames.length > 0
                                  ? `Skipped non-paid rows: ${group.excludedRows.sampleNames.join(", ")}`
                                  : undefined
                              }
                            >
                              {group.excludedRows.total} excluded ({formatExcludedSummary(group.excludedRows)})
                            </Badge>
                          )}
                          {group.duplicatesMerged > 0 && (
                            <Badge
                              variant="warning"
                              title={`Merged duplicate paid rows: ${group.mergedNames.join(", ")}`}
                            >
                              {group.duplicatesMerged} duplicate{group.duplicatesMerged === 1 ? "" : "s"} merged
                            </Badge>
                          )}
                          {group.missingPhoneCount > 0 && (
                            <Badge variant="outline">{group.missingPhoneCount} missing WhatsApp</Badge>
                          )}
                        </div>
                        {group.rawSample && (
                          <p className="text-muted-foreground truncate text-xs">From file: {group.rawSample}</p>
                        )}
                        {group.excludedRows.total > 0 && (
                          <p className="text-muted-foreground text-xs">
                            Left out {formatExcludedSummary(group.excludedRows)} payment attempt
                            {group.excludedRows.total === 1 ? "" : "s"}.
                            {group.leftOut.length > 0
                              ? " Tick any of them below to save them as paid."
                              : " Each of them also paid, so they are already counted."}
                          </p>
                        )}
                        {group.mergedNames.length > 0 && (
                          <p className="text-muted-foreground text-xs">
                            Same-month duplicates combined: {group.mergedNames.slice(0, 4).join(", ")}
                            {group.mergedNames.length > 4 ? ` +${group.mergedNames.length - 4} more` : ""}
                          </p>
                        )}
                      </div>
                    </div>

                    {map.include && (
                      <div className="grid gap-2.5 pl-6 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label className="text-xs">Save into class</Label>
                          <Select value={map.target} onValueChange={(v) => updateMapping(idx, { target: v })}>
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__new__">+ Create new class in this batch</SelectItem>
                              {batchClasses.map((c) => (
                                <SelectItem key={c.id} value={c.id}>
                                  {c.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        {map.target === "__new__" && (
                          <div className="space-y-1">
                            <Label className="text-xs">New class name</Label>
                            <Input
                              value={map.newName}
                              onChange={(e) => updateMapping(idx, { newName: e.target.value })}
                              placeholder="e.g. 2027 Grand Revision"
                              className="h-8 text-xs"
                              maxLength={120}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {map.include && alreadyHasMonth && (
                      <p className="text-muted-foreground pl-6 text-xs">
                        <span className="font-medium text-foreground">Updating {monthLabel(month)}:</span> Newly paid
                        students will automatically clear from Due, while existing WhatsApp follow-ups stay saved.
                      </p>
                    )}

                    {map.include && (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={tween("move")}
                        className="space-y-2 sm:ml-6"
                      >
                        <div className="relative">
                          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
                          <Input
                            type="search"
                            value={map.query}
                            onChange={(e) => updateMapping(idx, { query: e.target.value })}
                            placeholder="Search name, email or phone"
                            aria-label={`Search students in ${group.detectedName || "this class"}`}
                            className="h-8 pl-8 text-base sm:text-xs"
                          />
                        </div>
                        <div className="max-h-80 overflow-auto rounded-lg border">
                          <table className="w-full text-xs">
                            <thead className="text-muted-foreground bg-background sticky top-0 z-10 border-b text-left">
                              <tr>
                                <th className="w-8 py-1.5 pl-2.5" aria-label="Save" />
                                <th className="py-1.5 pr-2 font-medium">Student</th>
                                <th className="py-1.5 pr-2 font-medium">WhatsApp</th>
                                <th className="py-1.5 pr-2.5 font-medium">Label / Fee</th>
                              </tr>
                            </thead>
                            {(
                              [
                                ["Paid", group.students],
                                ["Left out", group.leftOut],
                              ] as const
                            ).map(([title, list]) => {
                              if (list.length === 0) return null;
                              const ticked = list.filter((s) => map.picked.has(s.student_key)).length;
                              // Select all acts only on the students the search shows.
                              const shown = list.filter((s) => matchesStudentSearch(s, map.query));
                              const shownTicked = shown.filter((s) => map.picked.has(s.student_key)).length;
                              const sectionId = `grp-${idx}-${title === "Paid" ? "paid" : "out"}`;
                              return (
                                <tbody key={title}>
                                  <tr className="bg-muted/50 border-b">
                                    <td className="py-1.5 pl-2.5">
                                      <Checkbox
                                        id={sectionId}
                                        checked={
                                          shown.length > 0 && shownTicked === shown.length
                                            ? true
                                            : shownTicked === 0
                                              ? false
                                              : "indeterminate"
                                        }
                                        disabled={shown.length === 0}
                                        onCheckedChange={(v) =>
                                          tickStudents(
                                            idx,
                                            shown.map((s) => s.student_key),
                                            v === true,
                                          )
                                        }
                                        aria-label={`Tick all ${map.query.trim() ? "shown " : ""}${title.toLowerCase()} students`}
                                      />
                                    </td>
                                    <td colSpan={3} className="py-1.5 pr-2.5">
                                      <label htmlFor={sectionId} className="cursor-pointer font-medium">
                                        {title}
                                      </label>{" "}
                                      <span className="text-muted-foreground tabular-nums">
                                        {ticked} of {list.length} ticked
                                        {map.query.trim() && ` · ${shown.length} shown`}
                                      </span>
                                    </td>
                                  </tr>
                                  {shown.map((s) => {
                                    const phone = pickContactPhone(s.whatsapp_norm);
                                    const on = map.picked.has(s.student_key);
                                    const rowId = `${sectionId}-${s.student_key}`;
                                    return (
                                      <tr
                                        key={s.student_key}
                                        className={cn("border-b last:border-0", !on && "text-muted-foreground")}
                                      >
                                        <td className="py-1 pl-2.5">
                                          <Checkbox
                                            id={rowId}
                                            checked={on}
                                            onCheckedChange={(v) => tickStudents(idx, [s.student_key], v === true)}
                                          />
                                        </td>
                                        <td className="py-1 pr-2">
                                          <label htmlFor={rowId} className="cursor-pointer">
                                            <span className="font-medium">{s.full_name}</span>
                                            {s.left_out_reason && (
                                              <Badge variant="outline" className="ml-1.5 text-[10px]">
                                                {LEFT_OUT_LABEL[s.left_out_reason]}
                                              </Badge>
                                            )}
                                            {s.raw_email && (
                                              <span className="text-muted-foreground block truncate text-[11px]">
                                                {s.raw_email}
                                              </span>
                                            )}
                                          </label>
                                        </td>
                                        <td className="py-1 pr-2 tabular-nums">
                                          {phone.number ? (
                                            formatPhoneDisplay(phone.number)
                                          ) : (
                                            <span className="text-muted-foreground">
                                              {s.mobile_norm ? `Mobile ${formatPhoneDisplay(s.mobile_norm)}` : ""}
                                            </span>
                                          )}
                                        </td>
                                        <td className="py-1 pr-2.5">
                                          {s.export_label ? (
                                            <Badge variant="outline" className="text-[10px]">
                                              {s.export_label}
                                            </Badge>
                                          ) : s.amount !== null ? (
                                            <span className="text-muted-foreground tabular-nums">
                                              Rs. {s.amount.toLocaleString("en-LK")}
                                            </span>
                                          ) : null}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              );
                            })}
                          </table>
                        </div>
                      </motion.div>
                    )}
                  </div>
                );
              })}

              {conflictReason && (
                <div className="bg-destructive/10 text-destructive flex items-start gap-2 rounded-lg p-3 text-xs">
                  <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                  <span>{conflictReason}</span>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <StatefulButton
            disabled={!batchId || !parsed || selectedEntries.length === 0 || Boolean(conflictReason)}
            onClick={runImport}
            doneLabel="Saved"
          >
            Save {selectedEntries.reduce((n, e) => n + e.pick.students.length, 0)} students
          </StatefulButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
