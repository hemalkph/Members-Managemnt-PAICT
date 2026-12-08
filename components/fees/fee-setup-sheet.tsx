"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { FileSpreadsheetIcon, FileUpIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { UploadMonthDialog } from "@/components/fees/upload-month-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TabsContent } from "@/components/ui/tabs";
import { deleteFeeMonthAction } from "@/lib/actions/fees";
import { formatDateTime } from "@/lib/core/format";
import { monthLabel } from "@/lib/core/month";
import type { ComparedStudent } from "@/lib/fees/compare";
import type { FeeClassItem, FeeTemplateItem } from "@/lib/fees/queries";

// Large and rarely opened: load it the first time the tab is shown.
const TemplateEditor = dynamic(() => import("@/components/fees/template-editor").then((m) => m.TemplateEditor), {
  ssr: false,
});

/** The Templates and Uploaded months tabs. */
export function FeeSetupSheet({
  rows,
  templates,
  batches,
  classes,
  selectedBatchId,
  selectedClass,
  className: activeClassName,
  prevMonthLabelStr,
  currMonthLabelStr,
  currMonthTutes,
  nextMonthTutes,
  canEdit,
  onImported,
}: {
  rows: ComparedStudent[];
  templates: FeeTemplateItem[];
  batches: { id: string; name: string; isActive: boolean }[];
  classes: FeeClassItem[];
  selectedBatchId: string;
  selectedClass: FeeClassItem | null;
  className: string;
  prevMonthLabelStr: string;
  currMonthLabelStr: string;
  currMonthTutes: string[];
  nextMonthTutes: string[];
  canEdit: boolean;
  onImported: (v: { batchId: string; classId: string; month: string }) => void;
}) {
  const router = useRouter();
  const [pendingDeleteMonth, startDeleteMonth] = useTransition();

  const removeMonthImport = (monthKey: string) => {
    if (!selectedClass) return;
    startDeleteMonth(async () => {
      const res = await deleteFeeMonthAction({ class_id: selectedClass.id, month: monthKey });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  };

  // Sample student context for the live WhatsApp preview in TemplateEditor.
  const sampleStudent = rows.find((r) => r.kind === "due") ?? rows[0] ?? null;
  const sampleContext = {
    fullName: sampleStudent?.fullName ?? "Ayodya Karunasena",
    className: activeClassName,
    monthLabel: currMonthLabelStr,
    prevMonthLabel: prevMonthLabelStr,
    amount: sampleStudent?.prevAmount ?? sampleStudent?.currAmount ?? 3000,
    institute: sampleStudent?.institute || "Online",
    label: sampleStudent?.primaryLabel || "",
    tutes: currMonthTutes.length > 0 ? currMonthTutes : ["Unit 07 - Database Systems", "SQL Practice Pack"],
    nextMonthTutes: nextMonthTutes.length > 0 ? nextMonthTutes : ["Unit 08 - Computer Networks"],
  };

  return (
    <>
      {/* TAB 3: Customizable WhatsApp Message Templates */}
      <TabsContent value="templates">
        <TemplateEditor templates={templates} sampleContext={sampleContext} canEdit={canEdit} />
      </TabsContent>

      {/* TAB 3: Uploaded Months History */}
      <TabsContent value="months">
        {!selectedClass || selectedClass.months.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheetIcon}
            title="No uploaded months for this class yet"
            description="Upload your Excel or CSV monthly paid exports to begin tracking."
          />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Uploaded months — {selectedClass.name}</CardTitle>
              <CardDescription>
                Re-upload any ongoing month at any time — newly paid students clear from Due automatically while your
                WhatsApp follow-up history is preserved.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {selectedClass.months.map((m) => (
                <div
                  key={m.month}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{monthLabel(m.month)}</span>
                      <Badge variant="secondary">{m.uniqueStudentCount} unique students</Badge>
                      {m.duplicatesMerged > 0 && <Badge variant="outline">{m.duplicatesMerged} duplicate merged</Badge>}
                    </div>
                    <p className="text-muted-foreground text-xs">
                      File: {m.fileName} · Uploaded {formatDateTime(m.uploadedAt)}
                      {m.uploadedByName ? ` by ${m.uploadedByName}` : ""}
                    </p>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1.5">
                      <UploadMonthDialog
                        batches={batches}
                        classes={classes}
                        defaultBatchId={selectedBatchId}
                        activeClassId={selectedClass.id}
                        defaultMonth={m.month}
                        onImported={onImported}
                      >
                        <Button variant="outline" size="sm" className="h-7 text-xs">
                          <FileUpIcon /> Re-upload
                        </Button>
                      </UploadMonthDialog>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-destructive hover:text-destructive size-7"
                            aria-label={`Remove ${monthLabel(m.month)} import`}
                            disabled={pendingDeleteMonth}
                          >
                            <Trash2Icon className="size-3.5" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Remove {monthLabel(m.month)} paid list?</AlertDialogTitle>
                            <AlertDialogDescription>
                              This deletes the imported student rows for {selectedClass.name} ({monthLabel(m.month)}
                              ). You can upload the file again any time.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => removeMonthImport(m.month)}
                              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                              Remove month
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </TabsContent>
    </>
  );
}
