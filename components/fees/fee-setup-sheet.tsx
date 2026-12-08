"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ArrowRightIcon, FileUpIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { UploadMonthDialog } from "@/components/fees/upload-month-dialog";
import { BookletEmblem } from "@/components/tutes/booklet-emblem";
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
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { deleteFeeMonthAction } from "@/lib/actions/fees";
import { formatDateTime } from "@/lib/core/format";
import { monthLabel } from "@/lib/core/month";
import type { ComparedStudent } from "@/lib/fees/compare";
import type { FeeClassItem, FeeTemplateItem, ScheduledMonthTute } from "@/lib/fees/queries";

// Large and rarely opened: load it the first time the sheet opens.
const TemplateEditor = dynamic(() => import("@/components/fees/template-editor").then((m) => m.TemplateEditor), {
  ssr: false,
});

/** Setup, out of the way of the list: message templates, the uploaded months and this month's tutes. */
export function FeeSetupSheet({
  open,
  onOpenChange,
  rows,
  templates,
  batches,
  classes,
  selectedBatchId,
  selectedClass,
  className: activeClassName,
  prevMonthLabelStr,
  currMonthLabelStr,
  currTutes,
  nextMonthTutes,
  missingTutesForTemplate,
  canEdit,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rows: ComparedStudent[];
  templates: FeeTemplateItem[];
  batches: { id: string; name: string; isActive: boolean }[];
  classes: FeeClassItem[];
  selectedBatchId: string;
  selectedClass: FeeClassItem | null;
  className: string;
  prevMonthLabelStr: string;
  currMonthLabelStr: string;
  currTutes: ScheduledMonthTute[];
  nextMonthTutes: string[];
  missingTutesForTemplate: boolean;
  canEdit: boolean;
  onImported: (v: { batchId: string; classId: string; month: string }) => void;
}) {
  const router = useRouter();
  const [pendingDeleteMonth, startDeleteMonth] = useTransition();
  const tuteNames = currTutes.map((t) => t.tuteName);

  const removeMonthImport = (monthKey: string) => {
    if (!selectedClass) return;
    startDeleteMonth(async () => {
      const res = await deleteFeeMonthAction({ class_id: selectedClass.id, month: monthKey }).catch(() => null);
      if (!res?.ok) {
        toast.error(res ? res.error : "Could not remove. Check the connection and try again");
        return;
      }
      toast.success(res.message);
      router.refresh();
    });
  };

  // A sample student for the template preview.
  const sampleStudent = rows.find((r) => r.kind === "due") ?? rows[0] ?? null;
  const sampleContext = {
    fullName: sampleStudent?.fullName ?? "Ayodya Karunasena",
    className: activeClassName,
    monthLabel: currMonthLabelStr,
    prevMonthLabel: prevMonthLabelStr,
    amount: sampleStudent?.prevAmount ?? sampleStudent?.currAmount ?? 3000,
    institute: sampleStudent?.institute || "Online",
    label: sampleStudent?.primaryLabel || "",
    tutes: tuteNames.length > 0 ? tuteNames : ["Unit 07 - Database Systems", "SQL Practice Pack"],
    nextMonthTutes: nextMonthTutes.length > 0 ? nextMonthTutes : ["Unit 08 - Computer Networks"],
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-4xl">
        <SheetHeader className="border-b px-6 py-4">
          <SheetTitle>Setup</SheetTitle>
          <SheetDescription>Message templates, uploaded months and this month&apos;s tutes</SheetDescription>
        </SheetHeader>

        <section className="grid gap-3 border-b px-6 py-5" aria-labelledby="setup-tutes">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="setup-tutes" className="text-base font-medium">
              Tutes in {currMonthLabelStr}
            </h3>
            <Button asChild variant="ghost" size="sm">
              <Link href="/admin/class-ops?tab=plan">
                Manage in Classes <ArrowRightIcon />
              </Link>
            </Button>
          </div>
          {currTutes.length > 0 ? (
            <ul className="flex flex-wrap gap-3">
              {currTutes.map((t) => (
                <li key={t.id} className="flex w-20 flex-col items-center gap-1.5 text-center">
                  <BookletEmblem name={t.tuteName} code={t.tuteCode} />
                  <span className="text-muted-foreground line-clamp-2 text-xs">{t.tuteName}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={missingTutesForTemplate ? "text-sm" : "text-muted-foreground text-sm"}>
              {missingTutesForTemplate
                ? "The default template lists this month's tutes, but none are planned yet"
                : "None planned yet. Planned tutes fill {tutes} in the message"}
            </p>
          )}
        </section>

        <section className="grid gap-3 border-b px-6 py-5" aria-labelledby="setup-months">
          <h3 id="setup-months" className="text-base font-medium">
            Uploaded months{selectedClass ? ` for ${selectedClass.name}` : ""}
          </h3>
          {!selectedClass || selectedClass.months.length === 0 ? (
            <p className="text-muted-foreground text-sm">No months uploaded for this class yet</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {selectedClass.months.map((m) => (
                <li key={m.month} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm">
                  <div className="grid min-w-0 gap-0.5">
                    <p>
                      <span className="font-medium">{monthLabel(m.month)}</span>{" "}
                      <span className="text-muted-foreground font-mono text-xs tabular-nums">
                        {m.uniqueStudentCount} students
                        {m.duplicatesMerged > 0 ? `, ${m.duplicatesMerged} duplicates merged` : ""}
                      </span>
                    </p>
                    <p className="text-muted-foreground truncate text-xs">
                      {m.fileName}, uploaded {formatDateTime(m.uploadedAt)}
                      {m.uploadedByName ? ` by ${m.uploadedByName}` : ""}
                    </p>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1">
                      <UploadMonthDialog
                        batches={batches}
                        classes={classes}
                        defaultBatchId={selectedBatchId}
                        activeClassId={selectedClass.id}
                        defaultMonth={m.month}
                        onImported={onImported}
                      >
                        <Button variant="ghost" size="sm">
                          <FileUpIcon /> Upload again
                        </Button>
                      </UploadMonthDialog>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-muted-foreground hover:text-destructive"
                            aria-label={`Remove ${monthLabel(m.month)} paid list`}
                            disabled={pendingDeleteMonth}
                          >
                            <Trash2Icon />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Remove the {monthLabel(m.month)} paid list?</AlertDialogTitle>
                            <AlertDialogDescription>
                              This deletes the students read for {selectedClass.name} in {monthLabel(m.month)}. You can
                              upload the file again any time.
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
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="grid gap-3 px-6 py-5" aria-labelledby="setup-templates">
          <h3 id="setup-templates" className="text-base font-medium">
            Message templates
          </h3>
          {open && <TemplateEditor templates={templates} sampleContext={sampleContext} canEdit={canEdit} />}
        </section>
      </SheetContent>
    </Sheet>
  );
}
