"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  FileSpreadsheetIcon,
  Loader2Icon,
  SparklesIcon,
  UploadIcon,
} from "lucide-react";
import { toast } from "sonner";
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
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { importAlStudentsBatchAction } from "@/lib/actions/al-results";
import {
  buildDeduplicatedStudents,
  defaultExamYearValues,
  parseStudentsWorkbook,
  type ParsedStudentsWorkbook,
} from "@/lib/al-results/parse-students";
import type { AlCampaign } from "@/lib/al-results/types";

const CHUNK_SIZE = 500;

export function UploadStudentsDialog({
  open,
  onOpenChange,
  campaign,
  existingStudentCount,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaign: AlCampaign;
  existingStudentCount: number;
  onImported: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [workbook, setWorkbook] = useState<ParsedStudentsWorkbook | null>(null);
  const [selectedYears, setSelectedYears] = useState<string[]>([]);
  const [mode, setMode] = useState<"upsert" | "replace">("upsert");
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);

  const preview = useMemo(() => {
    if (!workbook || selectedYears.length === 0) return null;
    return buildDeduplicatedStudents(workbook, campaign.examYear, selectedYears);
  }, [workbook, campaign.examYear, selectedYears]);

  async function handleFileChange(file: File | null) {
    if (!file) return;
    setParsing(true);
    setParseError(null);
    setWorkbook(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = await parseStudentsWorkbook(file.name, buffer);
      setWorkbook(parsed);
      setSelectedYears(defaultExamYearValues(parsed.examYearCounts, campaign.examYear));
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Could not read this file.");
    } finally {
      setParsing(false);
    }
  }

  function toggleYear(rawValue: string) {
    setSelectedYears((prev) =>
      prev.includes(rawValue) ? prev.filter((x) => x !== rawValue) : [...prev, rawValue],
    );
  }

  async function handleImport() {
    if (!workbook || !preview || preview.students.length === 0) return;
    setImporting(true);
    setProgress(5);
    try {
      const rows = preview.students;
      const totalChunks = Math.ceil(rows.length / CHUNK_SIZE);
      // One id for all batches, so replace mode removes old rows only after the last batch.
      const importId = crypto.randomUUID();
      let savedTotal = 0;

      for (let i = 0; i < totalChunks; i++) {
        const slice = rows.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        const res = await importAlStudentsBatchAction({
          campaign_id: campaign.id,
          file_name: workbook.fileName,
          raw_row_count: preview.rawRowCount,
          duplicates_merged: preview.duplicatesMerged,
          mode,
          import_id: importId,
          finalize: i === totalChunks - 1,
          rows: slice,
        });
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        savedTotal += res.data?.saved ?? slice.length;
        setProgress(Math.round(((i + 1) / totalChunks) * 100));
      }

      toast.success(
        `Imported ${savedTotal.toLocaleString()} unique students (${preview.duplicatesMerged} duplicate${preview.duplicatesMerged === 1 ? "" : "s"} merged)`,
      );
      setWorkbook(null);
      setProgress(0);
      onOpenChange(false);
      onImported();
    } finally {
      setImporting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !importing && onOpenChange(next)}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheetIcon className="text-primary size-5" />
            Upload LMS Students Export ({campaign.title})
          </DialogTitle>
          <DialogDescription>
            Upload <strong>Results.xlsx</strong> (or CSV). Multi-account students are merged into one record
            automatically, and missing/parent NICs are recovered across the workbook when another account has the
            student&apos;s real NIC.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="border-border bg-muted/30 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-center">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              className="hidden"
              onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
            />
            <UploadIcon className="text-muted-foreground size-7" />
            <div className="space-y-0.5">
              <p className="text-sm font-medium">
                {workbook ? workbook.fileName : "Choose Results.xlsx or Students CSV"}
              </p>
              <p className="text-muted-foreground text-xs">
                Parsed securely in your browser before saving — zero data lost on re-upload.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={parsing || importing}
              onClick={() => fileInputRef.current?.click()}
            >
              {parsing ? <Loader2Icon className="mr-1.5 size-4 animate-spin" /> : null}
              {workbook ? "Choose different file" : "Select file"}
            </Button>
          </div>

          {parseError && (
            <div className="bg-destructive/10 text-destructive flex items-start gap-2 rounded-lg p-3 text-sm">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {workbook && (
            <>
              <div className="space-y-2">
                <Label className="text-xs font-semibold uppercase tracking-wide">
                  Exam years to include from {workbook.totalRows.toLocaleString()} total rows
                </Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {workbook.examYearCounts.map((yc) => {
                    const checked = selectedYears.includes(yc.rawValue);
                    return (
                      <label
                        key={yc.rawValue || "__blank__"}
                        className="border-border hover:bg-muted/40 flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm"
                      >
                        <span className="flex items-center gap-2">
                          <Checkbox checked={checked} onCheckedChange={() => toggleYear(yc.rawValue)} />
                          <span className="font-medium">{yc.label}</span>
                        </span>
                        <span className="text-muted-foreground text-xs tabular-nums">
                          {yc.count.toLocaleString()} rows ({yc.enrolledCount.toLocaleString()} enrolled)
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {preview && (
                <div className="space-y-3 rounded-xl border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      <CheckCircle2Icon className="text-success size-4" />
                      Deduplication &amp; NIC Health Preview
                    </span>
                    <Badge variant="secondary" className="tabular-nums">
                      {preview.uniqueCount.toLocaleString()} unique students
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="bg-muted/40 rounded-lg p-2.5">
                      <p className="text-muted-foreground text-[11px]">Bought + active</p>
                      <p className="text-lg font-semibold tabular-nums">{preview.qualityCount.toLocaleString()}</p>
                    </div>
                    <div className="bg-muted/40 rounded-lg p-2.5">
                      <p className="text-muted-foreground text-[11px]">Duplicates merged</p>
                      <p className="text-lg font-semibold tabular-nums">
                        {preview.duplicatesMerged.toLocaleString()}
                      </p>
                    </div>
                    <div className="bg-muted/40 rounded-lg p-2.5">
                      <p className="text-muted-foreground text-[11px]">Valid student NIC</p>
                      <p className="text-success text-lg font-semibold tabular-nums">
                        {preview.validNicCount.toLocaleString()}
                      </p>
                    </div>
                    <div className="bg-muted/40 rounded-lg p-2.5">
                      <p className="text-muted-foreground text-[11px]">Parent / Missing NIC</p>
                      <p className="text-amber-600 dark:text-warning text-lg font-semibold tabular-nums">
                        {(preview.parentNicCount + preview.missingOrInvalidNicCount).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {preview.recoveredNicsCount > 0 && (
                    <div className="bg-primary/10 text-primary flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium">
                      <SparklesIcon className="size-4 shrink-0" />
                      Recovered {preview.recoveredNicsCount} real student NIC
                      {preview.recoveredNicsCount === 1 ? "" : "s"} automatically from alternate LMS accounts!
                    </div>
                  )}

                  {preview.mergedSampleNames.length > 0 && (
                    <p className="text-muted-foreground text-xs">
                      <span className="font-medium">Merged duplicates include:</span>{" "}
                      {preview.mergedSampleNames.slice(0, 6).join(", ")}
                      {preview.mergedSampleNames.length > 6
                        ? ` + ${preview.mergedSampleNames.length - 6} more`
                        : ""}
                    </p>
                  )}

                  {existingStudentCount > 0 && (
                    <div className="border-border space-y-2 border-t pt-3">
                      <Label className="text-xs font-semibold uppercase tracking-wide">Import mode</Label>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => setMode("upsert")}
                          className={`rounded-lg border p-2.5 text-left text-xs transition ${
                            mode === "upsert" ? "border-primary bg-primary/5" : "border-border"
                          }`}
                        >
                          <p className="font-semibold">Safe update (Recommended)</p>
                          <p className="text-muted-foreground mt-0.5">
                            Adds new students &amp; refreshes activity. Keeps all collected results, assignments &amp;
                            notes.
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => setMode("replace")}
                          className={`rounded-lg border p-2.5 text-left text-xs transition ${
                            mode === "replace" ? "border-destructive bg-destructive/5" : "border-border"
                          }`}
                        >
                          <p className="text-destructive font-semibold">Replace the list</p>
                          <p className="text-muted-foreground mt-0.5">
                            After the import, removes students who are not in this file. Students someone has
                            assigned, messaged, noted or recorded a result for are always kept.
                          </p>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {importing && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span>Saving students to database…</span>
                <span className="tabular-nums">{progress}%</span>
              </div>
              <Progress value={progress} />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={importing} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={importing || !preview || preview.students.length === 0}
            onClick={() => void handleImport()}
          >
            {importing ? <Loader2Icon className="mr-1.5 size-4 animate-spin" /> : null}
            Import {preview ? preview.uniqueCount.toLocaleString() : 0} students
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
