"use client";

import { useEffect, useEffectEvent, useState, useTransition } from "react";
import {
  AlertTriangleIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CheckCircle2Icon,
  ClipboardPasteIcon,
  CopyIcon,
  ExternalLinkIcon,
  Loader2Icon,
  MessageCircleIcon,
  PhoneIcon,
  PlusIcon,
  SearchCheckIcon,
  SparklesIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import type { DoenetsHelper } from "@/components/al-results/use-doenets-helper";
import { markAlMessagedAction, saveAlStudentResultAction } from "@/lib/actions/al-results";
import { helperNic, helperResultProblem } from "@/lib/al-results/doenets-helper";
import { renderAlMessage } from "@/lib/al-results/message";
import { parseDoenetsText, type ParsedDoenetsResult } from "@/lib/al-results/parse-doenets";
import {
  AL_GRADES,
  AL_STREAMS,
  alWhatsAppUrl,
  buildAlWhatsAppMessage,
  CHECK_STATUS_META,
  DOENETS_RESULTS_URL,
  formatResultSummary,
  isIctSubjectName,
  isResultRecorded,
  NIC_STATUS_META,
  SHY_META,
  type AlCheckStatus,
  type AlResultSource,
  type AlStudent,
  type AlSubjectGrade,
  type AlTeamMember,
} from "@/lib/al-results/types";
import { formatPhoneDisplay } from "@/lib/fees/phone";
import { cn } from "@/lib/utils";

const QUICK_STATUSES: AlCheckStatus[] = [
  "found",
  "not_found",
  "need_index",
  "called",
  "no_answer",
  "wrong_number",
  "pending",
  "skipped",
];

const GRADE_PILL_STYLES: Record<string, string> = {
  A: "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  B: "border-blue-500/40 bg-blue-500/15 text-blue-700 dark:text-blue-300",
  C: "border-teal-500/40 bg-teal-500/15 text-teal-700 dark:text-teal-300",
  S: "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  F: "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300",
  AB: "border-border bg-muted text-muted-foreground",
};

function defaultSubjects(existing: AlSubjectGrade[]): AlSubjectGrade[] {
  if (existing.length >= 3) return existing;
  const rows = [...existing];
  if (!rows.some((r) => isIctSubjectName(r.name))) {
    rows.unshift({ name: "Information & Communication Technology", grade: "" });
  }
  while (rows.length < 3) rows.push({ name: "", grade: "" });
  return rows;
}

export function StudentResultDrawer({
  student,
  positionLabel,
  examYear,
  publicUrl,
  messageTemplate,
  senderName,
  team,
  canEdit,
  hasPrev,
  hasNext,
  onClose,
  onPrev,
  onNext,
  onClaimNext,
  onSaved,
  helper,
}: {
  student: AlStudent | null;
  positionLabel: string;
  examYear: number;
  publicUrl: string;
  /** The campaign's WhatsApp request message (placeholders not yet filled). */
  messageTemplate: string;
  senderName: string;
  team: AlTeamMember[];
  canEdit: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onClaimNext: () => void;
  onSaved: (updated: Partial<AlStudent> & { id: string }, advance?: boolean) => void;
  /** The doenets.lk helper userscript, when this browser has it. */
  helper: DoenetsHelper;
}) {
  const [nic, setNic] = useState("");
  const [checkStatus, setCheckStatus] = useState<AlCheckStatus>("pending");
  const [assignedTo, setAssignedTo] = useState<string>("__none__");
  const [examIndex, setExamIndex] = useState("");
  const [doeName, setDoeName] = useState("");
  const [stream, setStream] = useState("");
  const [ictGrade, setIctGrade] = useState("");
  const [subjects, setSubjects] = useState<AlSubjectGrade[]>([]);
  const [generalEnglish, setGeneralEnglish] = useState("");
  const [commonGeneralTest, setCommonGeneralTest] = useState("");
  const [zScore, setZScore] = useState("");
  const [districtRank, setDistrictRank] = useState("");
  const [islandRank, setIslandRank] = useState("");
  const [notes, setNotes] = useState("");
  const [rawPaste, setRawPaste] = useState("");
  const [resultSource, setResultSource] = useState<AlResultSource>("manual");
  const [pasteFrom, setPasteFrom] = useState<"doenets_paste" | "whatsapp_reply">("doenets_paste");
  const [consent, setConsent] = useState(false);
  const [lastParse, setLastParse] = useState<ParsedDoenetsResult | null>(null);
  const [saving, startSaving] = useTransition();

  const [syncedStudentId, setSyncedStudentId] = useState<string | null>(null);
  if (student && student.id !== syncedStudentId) {
    setSyncedStudentId(student.id);
    setNic(student.nic);
    setCheckStatus(student.checkStatus);
    setAssignedTo(student.assignedTo ?? "__none__");
    setExamIndex(student.examIndexNumber);
    setDoeName(student.doeName);
    setStream(student.stream);
    setIctGrade(student.ictGrade);
    setSubjects(defaultSubjects(student.subjects));
    setGeneralEnglish(student.generalEnglishGrade);
    setCommonGeneralTest(student.commonGeneralTest);
    setZScore(student.zScore !== null ? String(student.zScore) : "");
    setDistrictRank(student.districtRank !== null ? String(student.districtRank) : "");
    setIslandRank(student.islandRank !== null ? String(student.islandRank) : "");
    setNotes(student.followupNotes);
    setRawPaste(student.rawResultPaste);
    setResultSource(student.resultSource ?? "manual");
    setPasteFrom(student.resultSource === "whatsapp_reply" ? "whatsapp_reply" : "doenets_paste");
    setConsent(Boolean(student.consentAt));
    setLastParse(null);
  } else if (!student && syncedStudentId !== null) {
    setSyncedStudentId(null);
  }

  const helperJob = student && helperNic(nic) ? { jobId: student.id, nic: helperNic(nic)!, year: examYear } : null;

  // Results from the doenets.lk tab land only on the student they were checked for.
  const onHelperMessage = useEffectEvent((msg: Parameters<Parameters<DoenetsHelper["subscribe"]>[0]>[0]) => {
    if (!student || msg.jobId !== student.id) {
      toast.info("A doenets.lk result came in for a student who isn't open, so it was left out.");
      return;
    }
    if (msg.type === "notice") {
      // The member is usually looking at the doenets.lk side, so keep it up a little longer.
      toast.warning(msg.text, { duration: 10_000 });
      return;
    }
    const problem = helperResultProblem(msg.text, nic);
    if (problem) {
      toast.error(problem);
      return;
    }
    applyParsedText(msg.text, "doenets_paste");
  });
  const { subscribe } = helper;
  useEffect(() => subscribe(onHelperMessage), [subscribe]);

  // With auto-check on, a newly opened student goes straight to the open doenets.lk tab.
  const autoCheck = useEffectEvent(() => {
    if (!student || !helperJob || !canEdit || !helper.version || !helper.autoCheck || !helper.tabOpen) return;
    if (isResultRecorded(student)) return;
    helper.check(helperJob);
  });
  const openStudentId = student?.id;
  useEffect(() => {
    if (openStudentId) autoCheck();
  }, [openStudentId]);

  if (!student) {
    return (
      <Sheet open={false} onOpenChange={() => onClose()}>
        <SheetContent side="right" />
      </Sheet>
    );
  }

  function applyParsedText(text: string, from: "doenets_paste" | "whatsapp_reply" = pasteFrom) {
    setPasteFrom(from);
    setRawPaste(text);
    const parsed = parseDoenetsText(text, nic || student?.nic);
    setLastParse(parsed);
    if (parsed.fieldsDetected === 0) return;

    if (parsed.examIndexNumber) setExamIndex(parsed.examIndexNumber);
    if (parsed.doeName) setDoeName(parsed.doeName);
    if (parsed.stream) setStream(parsed.stream);
    if (parsed.zScore !== null) setZScore(String(parsed.zScore));
    if (parsed.districtRank !== null) setDistrictRank(String(parsed.districtRank));
    if (parsed.islandRank !== null) setIslandRank(String(parsed.islandRank));
    if (parsed.generalEnglishGrade) setGeneralEnglish(parsed.generalEnglishGrade);
    if (parsed.commonGeneralTest) setCommonGeneralTest(parsed.commonGeneralTest);
    if (parsed.subjects.length > 0) {
      setSubjects(defaultSubjects(parsed.subjects));
    }
    if (parsed.ictGrade) setIctGrade(parsed.ictGrade);
    if (parsed.nic && (!nic || student?.nicStatus !== "valid") && !parsed.nicMismatch) {
      setNic(parsed.nic);
    }
    setResultSource(from);
    // A student who sent their own result has agreed to share it.
    if (from === "whatsapp_reply") setConsent(true);
    setCheckStatus("found");

    if (parsed.nicMismatch) {
      toast.warning("Pasted NIC does not match this student's NIC — double check!");
    } else {
      toast.success(`Filled ${parsed.fieldsDetected} fields from the pasted text`);
    }
  }

  function handleIctGradeSelect(g: string) {
    const next = ictGrade === g ? "" : g;
    setIctGrade(next);
    // Keep the ICT subject row in sync automatically.
    setSubjects((prev) => {
      const idx = prev.findIndex((s) => isIctSubjectName(s.name));
      if (idx >= 0) {
        return prev.map((s, i) => (i === idx ? { ...s, grade: next } : s));
      }
      return [{ name: "Information & Communication Technology", grade: next }, ...prev];
    });
    if (next && checkStatus === "pending") setCheckStatus("found");
  }

  function updateSubject(index: number, patch: Partial<AlSubjectGrade>) {
    setSubjects((prev) => {
      const next = prev.map((s, i) => (i === index ? { ...s, ...patch } : s));
      const updated = next[index];
      if (updated && isIctSubjectName(updated.name) && patch.grade !== undefined) {
        setIctGrade(patch.grade);
      }
      return next;
    });
  }

  function handleSave(advanceAfter = false) {
    if (!student || !canEdit) return;
    const cleanSubjects = subjects
      .map((s) => ({ name: s.name.trim(), grade: s.grade.trim().toUpperCase() }))
      .filter((s) => s.name && s.grade);

    const parsedZ = zScore.trim() === "" ? null : Number(zScore.trim());
    if (parsedZ !== null && (!Number.isFinite(parsedZ) || parsedZ < -5 || parsedZ > 5)) {
      toast.error("Z-Score must be between -5.0000 and 5.0000.");
      return;
    }
    const parsedDr = districtRank.trim() === "" ? null : parseInt(districtRank.trim(), 10);
    if (parsedDr !== null && (!Number.isFinite(parsedDr) || parsedDr < 1)) {
      toast.error("Enter a valid positive District Rank.");
      return;
    }
    const parsedIr = islandRank.trim() === "" ? null : parseInt(islandRank.trim(), 10);
    if (parsedIr !== null && (!Number.isFinite(parsedIr) || parsedIr < 1)) {
      toast.error("Enter a valid positive Island Rank.");
      return;
    }

    const summary = formatResultSummary(cleanSubjects);
    // Checked on doenets.lk, or approved from the student's own form.
    const verified = checkStatus === "found" && (resultSource === "doenets_paste" || resultSource === "student_submission");
    const nextAssigned = assignedTo === "__none__" ? null : assignedTo;

    startSaving(async () => {
      const res = await saveAlStudentResultAction({
        student_id: student.id,
        nic: nic.trim(),
        check_status: checkStatus,
        assigned_to: nextAssigned,
        followup_notes: notes,
        result_source: resultSource,
        exam_index_number: examIndex.trim(),
        doe_name: doeName.trim(),
        stream: stream.trim(),
        ict_grade: ictGrade as "" | "A" | "B" | "C" | "S" | "F" | "AB" | "W" | "X",
        subjects: cleanSubjects as { name: string; grade: "" | "A" | "B" | "C" | "S" | "F" | "AB" | "W" | "X" }[],
        general_english_grade: generalEnglish as "" | "A" | "B" | "C" | "S" | "F" | "AB" | "W" | "X",
        common_general_test: commonGeneralTest.trim(),
        z_score: parsedZ,
        district_rank: parsedDr,
        island_rank: parsedIr,
        result_summary: summary,
        raw_result_paste: rawPaste,
        result_verified: verified,
        consent,
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success("Saved!");
      onSaved(
        {
          id: student.id,
          nic: nic.trim().toUpperCase(),
          checkStatus,
          assignedTo: nextAssigned,
          followupNotes: notes,
          resultSource,
          examIndexNumber: examIndex.trim(),
          doeName: doeName.trim(),
          stream: stream.trim(),
          ictGrade,
          subjects: cleanSubjects,
          generalEnglishGrade: generalEnglish,
          commonGeneralTest: commonGeneralTest.trim(),
          zScore: parsedZ,
          districtRank: parsedDr,
          islandRank: parsedIr,
          resultSummary: summary,
          rawResultPaste: rawPaste,
          resultVerified: verified,
          consentAt: student.consentAt ?? (consent ? new Date().toISOString() : null),
          updatedAt: res.data?.updatedAt ?? new Date().toISOString(),
        },
        advanceAfter,
      );
    });
  }

  const contactWa = student.whatsappNorm || student.mobileNorm;
  const congrats = Boolean(ictGrade && ["A", "B", "C"].includes(ictGrade) && checkStatus === "found");
  const waMessage = congrats
    ? buildAlWhatsAppMessage({ studentName: student.fullName, examYear, kind: "congrats", ictGrade })
    : renderAlMessage(messageTemplate, { studentName: student.fullName, examYear, formLink: publicUrl, senderName });

  function markMessaged() {
    if (!student || !canEdit || congrats) return;
    const id = student.id;
    void markAlMessagedAction(id).then((res) => {
      if (res.ok && res.data) onSaved({ id, messagedAt: res.data.messagedAt, lastContactedAt: res.data.messagedAt });
    });
  }

  return (
    <Sheet open={Boolean(student)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        {/* Header */}
        <SheetHeader className="border-border border-b px-5 py-4 pr-11">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={student.shyBucket === "1st" ? "success" : student.shyBucket === "2nd" ? "warning" : "secondary"}>
              {SHY_META[student.shyBucket].label}
            </Badge>
            <Badge
              variant={
                student.nicStatus === "valid"
                  ? "outline"
                  : student.nicStatus === "parent_nic"
                    ? "warning"
                    : "destructive"
              }
            >
              {NIC_STATUS_META[student.nicStatus].label}
            </Badge>
            {student.mergedCount > 1 && (
              <Badge variant="secondary">{student.mergedCount} accounts merged</Badge>
            )}
            <span className="text-muted-foreground ml-auto text-xs tabular-nums">{positionLabel}</span>
          </div>
          <SheetTitle className="text-lg leading-snug">{student.fullName}</SheetTitle>
          <SheetDescription className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
            <span>{student.school || "School not listed"}</span>
            {student.district && <span>· {student.district}</span>}
            {student.institute && <span>· {student.institute}</span>}
          </SheetDescription>
        </SheetHeader>

        {/* Scrollable body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Quick operator actions */}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={nic && !helper.version ? "default" : "outline"}
              disabled={!nic}
              onClick={() => {
                void navigator.clipboard?.writeText(nic);
                toast.success(`Copied NIC: ${nic}`);
              }}
            >
              <CopyIcon className="mr-1.5 size-3.5" />
              Copy NIC {nic ? `(${nic})` : "(Missing)"}
            </Button>

            {helper.version ? (
              <Button
                type="button"
                size="sm"
                disabled={!helperJob}
                title={helperJob ? "Fills in the doenets.lk tab for this student" : "This student has no usable NIC"}
                onClick={() => helperJob && helper.check(helperJob)}
              >
                <SearchCheckIcon className="mr-1.5 size-3.5" />
                Check on doenets.lk
              </Button>
            ) : (
              <Button type="button" size="sm" variant="outline" asChild>
                <a href={DOENETS_RESULTS_URL} target="_blank" rel="noopener noreferrer">
                  <ExternalLinkIcon className="mr-1.5 size-3.5" />
                  Open doenets.lk
                </a>
              </Button>
            )}

            {contactWa && (
              <Button type="button" size="sm" variant="outline" asChild>
                <a href={alWhatsAppUrl(contactWa, waMessage)} target="_blank" rel="noopener noreferrer" onClick={markMessaged}>
                  <MessageCircleIcon className="mr-1.5 size-3.5 text-emerald-600" />
                  {congrats ? "Send congrats" : student.messagedAt ? "Message again" : "Ask for results"}
                </a>
              </Button>
            )}

            {(student.mobile || student.whatsapp) && (
              <Button type="button" size="sm" variant="outline" asChild>
                <a href={`tel:${(student.mobile || student.whatsapp).replace(/\D/g, "")}`}>
                  <PhoneIcon className="mr-1.5 size-3.5" />
                  Call
                </a>
              </Button>
            )}
          </div>

          {/* Paste from doenets.lk auto-parser */}
          {canEdit && (
            <div className="border-primary/25 bg-primary/5 space-y-2 rounded-xl border p-3.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="doenets-paste" className="flex items-center gap-1.5 text-xs font-semibold">
                  <ClipboardPasteIcon className="text-primary size-3.5" />
                  Paste a result
                </Label>
                {rawPaste && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-xs"
                    onClick={() => applyParsedText(rawPaste)}
                  >
                    <SparklesIcon className="mr-1 size-3" />
                    Re-parse
                  </Button>
                )}
              </div>
              <div className="flex gap-1.5" role="radiogroup" aria-label="Where the pasted text is from">
                {(
                  [
                    ["doenets_paste", "From doenets.lk"],
                    ["whatsapp_reply", "Student's WhatsApp reply"],
                  ] as const
                ).map(([key, label]) => (
                  <Button
                    key={key}
                    type="button"
                    size="sm"
                    role="radio"
                    aria-checked={pasteFrom === key}
                    variant={pasteFrom === key ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setPasteFrom(key)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <Textarea
                id="doenets-paste"
                rows={3}
                value={rawPaste}
                placeholder={
                  pasteFrom === "whatsapp_reply"
                    ? "Copy the student's reply from WhatsApp and paste it here. Index, Stream, ICT, Subjects, Z-Score and Ranks fill in."
                    : "On doenets.lk press Ctrl+A then Ctrl+C, then paste here. Index, Stream, ICT, Subjects, Z-Score and Ranks fill in."
                }
                className="bg-background text-xs font-mono"
                onPaste={(e) => {
                  const text = e.clipboardData.getData("text");
                  if (text.trim()) {
                    e.preventDefault();
                    applyParsedText(text);
                  }
                }}
                onChange={(e) => setRawPaste(e.target.value)}
              />
              {lastParse && lastParse.nicMismatch && (
                <div className="bg-destructive/15 text-destructive flex items-start gap-2 rounded-lg p-2 text-xs font-medium">
                  <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                  <span>{lastParse.warnings[0]}</span>
                </div>
              )}
              {lastParse && lastParse.fieldsDetected > 0 && !lastParse.nicMismatch && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <CheckCircle2Icon className="text-success size-3.5" />
                  <span className="text-success font-medium">Auto-parsed:</span>
                  {lastParse.examIndexNumber && <Badge variant="secondary">Index {lastParse.examIndexNumber}</Badge>}
                  {lastParse.ictGrade && <Badge variant="success">ICT: {lastParse.ictGrade}</Badge>}
                  {lastParse.zScore !== null && <Badge variant="secondary">Z: {lastParse.zScore.toFixed(4)}</Badge>}
                  {lastParse.districtRank !== null && <Badge variant="secondary">DR #{lastParse.districtRank}</Badge>}
                  {lastParse.islandRank !== null && <Badge variant="secondary">IR #{lastParse.islandRank}</Badge>}
                </div>
              )}
            </div>
          )}

          {/* Check Status + Assignee + Editable NIC */}
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold uppercase tracking-wide">Checking Status</Label>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {QUICK_STATUSES.map((stKey) => {
                  const active = checkStatus === stKey;
                  return (
                    <button
                      key={stKey}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setCheckStatus(stKey)}
                      className={cn(
                        "rounded-lg border px-2 py-1.5 text-xs font-medium transition",
                        active
                          ? "border-primary bg-primary text-primary-foreground shadow-xs"
                          : "border-border hover:bg-muted/60 text-foreground",
                      )}
                    >
                      {CHECK_STATUS_META[stKey].shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="al-nic" className="text-xs">
                  Student NIC (editable if parent/typo NIC)
                </Label>
                <Input
                  id="al-nic"
                  value={nic}
                  disabled={!canEdit}
                  onChange={(e) => setNic(e.target.value.toUpperCase())}
                  placeholder="200712345678"
                  className="font-mono text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Assigned Member</Label>
                <Select value={assignedTo} onValueChange={setAssignedTo} disabled={!canEdit}>
                  <SelectTrigger>
                    <SelectValue placeholder="Unassigned" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Unassigned</SelectItem>
                    {team.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.fullName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <Separator />

          {/* Structured DoE A/L Results */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide">Structured A/L Result</h3>
              {formatResultSummary(subjects.filter((s) => s.name && s.grade)) && (
                <Badge variant="default" className="tabular-nums">
                  {formatResultSummary(subjects.filter((s) => s.name && s.grade))}
                </Badge>
              )}
            </div>

            {/* Prominent ICT Grade Picker */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">ICT Result</Label>
              <div className="flex flex-wrap gap-1.5">
                {["A", "B", "C", "S", "F", "AB"].map((g) => {
                  const active = ictGrade === g;
                  return (
                    <button
                      key={g}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => handleIctGradeSelect(g)}
                      className={cn(
                        "min-w-11 rounded-lg border px-3 py-1.5 text-sm font-bold transition",
                        active
                          ? cn(GRADE_PILL_STYLES[g], "ring-primary/40 ring-2")
                          : "border-border hover:bg-muted/60 text-muted-foreground",
                      )}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="al-index" className="text-xs">
                  DoE Exam Index Number
                </Label>
                <Input
                  id="al-index"
                  value={examIndex}
                  disabled={!canEdit}
                  onChange={(e) => setExamIndex(e.target.value)}
                  placeholder="e.g. 1234567"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Subject Stream</Label>
                <Select
                  value={AL_STREAMS.includes(stream as (typeof AL_STREAMS)[number]) ? stream : stream ? "__custom__" : "__none__"}
                  onValueChange={(v) => {
                    if (v === "__none__") setStream("");
                    else if (v !== "__custom__") setStream(v);
                  }}
                  disabled={!canEdit}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select stream" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Not set</SelectItem>
                    {AL_STREAMS.map((st) => (
                      <SelectItem key={st} value={st}>
                        {st}
                      </SelectItem>
                    ))}
                    {stream && !AL_STREAMS.includes(stream as (typeof AL_STREAMS)[number]) && (
                      <SelectItem value="__custom__">{stream}</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="al-zscore" className="text-xs">
                  Z-Score
                </Label>
                <Input
                  id="al-zscore"
                  inputMode="decimal"
                  value={zScore}
                  disabled={!canEdit}
                  onChange={(e) => setZScore(e.target.value)}
                  placeholder="1.8452"
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="al-dr" className="text-xs">
                  District Rank
                </Label>
                <Input
                  id="al-dr"
                  inputMode="numeric"
                  value={districtRank}
                  disabled={!canEdit}
                  onChange={(e) => setDistrictRank(e.target.value.replace(/\D/g, ""))}
                  placeholder="14"
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="al-ir" className="text-xs">
                  Island Rank
                </Label>
                <Input
                  id="al-ir"
                  inputMode="numeric"
                  value={islandRank}
                  disabled={!canEdit}
                  onChange={(e) => setIslandRank(e.target.value.replace(/\D/g, ""))}
                  placeholder="285"
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            {/* Subject Rows */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Core Subjects &amp; Grades</Label>
                {canEdit && subjects.length < 6 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-xs"
                    onClick={() => setSubjects((prev) => [...prev, { name: "", grade: "" }])}
                  >
                    <PlusIcon className="mr-1 size-3" />
                    Add subject
                  </Button>
                )}
              </div>
              <div className="space-y-2">
                {subjects.map((subj, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <Input
                      value={subj.name}
                      disabled={!canEdit}
                      onChange={(e) => updateSubject(idx, { name: e.target.value })}
                      placeholder={`Subject ${idx + 1}`}
                      className="flex-1 text-sm"
                    />
                    <Select
                      value={subj.grade || "__none__"}
                      onValueChange={(v) => updateSubject(idx, { grade: v === "__none__" ? "" : v })}
                      disabled={!canEdit}
                    >
                      <SelectTrigger className="w-20 font-semibold">
                        <SelectValue placeholder="—" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">—</SelectItem>
                        {AL_GRADES.map((g) => (
                          <SelectItem key={g} value={g}>
                            {g}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {canEdit && subjects.length > 3 && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-8 shrink-0"
                        onClick={() => setSubjects((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2Icon className="size-3.5" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">General English</Label>
                <Select
                  value={generalEnglish || "__none__"}
                  onValueChange={(v) => setGeneralEnglish(v === "__none__" ? "" : v)}
                  disabled={!canEdit}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">—</SelectItem>
                    {AL_GRADES.map((g) => (
                      <SelectItem key={g} value={g}>
                        {g}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="al-cgt" className="text-xs">
                  Common General Test
                </Label>
                <Input
                  id="al-cgt"
                  value={commonGeneralTest}
                  disabled={!canEdit}
                  onChange={(e) => setCommonGeneralTest(e.target.value)}
                  placeholder="e.g. 072"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="al-doename" className="text-xs">
                  DoE Official Name
                </Label>
                <Input
                  id="al-doename"
                  value={doeName}
                  disabled={!canEdit}
                  onChange={(e) => setDoeName(e.target.value)}
                  placeholder="From result sheet"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="al-notes" className="text-xs">
                Follow-up Notes
              </Label>
              <Textarea
                id="al-notes"
                rows={2}
                value={notes}
                disabled={!canEdit}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Called on…, university preference, wrong NIC, remarks…"
              />
            </div>

            <div className="flex items-start gap-2.5">
              <Checkbox
                id="al-consent"
                checked={consent}
                disabled={!canEdit || Boolean(student.consentAt)}
                onCheckedChange={(v) => setConsent(v === true)}
                className="mt-0.5"
              />
              <Label htmlFor="al-consent" className="text-xs leading-snug font-normal">
                The student agreed that PA ICT may keep this result
                {student.consentAt ? ` (since ${new Date(student.consentAt).toLocaleDateString()})` : ""}. Needed before a
                result can be saved.
              </Label>
            </div>
          </div>

          <Separator />

          {/* LMS Class Activity & Student Details */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide">LMS Activity &amp; Profile</h3>
            <div className="grid grid-cols-5 gap-2 text-center">
              {[
                ["Enrol", student.enrollments],
                ["Live", student.liveSessions],
                ["Recs", student.recordingsWatched],
                ["Hours", student.studyHours],
                ["Papers", student.papersWritten],
              ].map(([label, val]) => (
                <div key={String(label)} className="bg-muted/50 rounded-lg py-2">
                  <p className="text-base font-semibold tabular-nums">{val}</p>
                  <p className="text-muted-foreground text-[11px]">{label}</p>
                </div>
              ))}
            </div>
            <dl className="grid grid-cols-[105px_1fr] gap-x-3 gap-y-1.5 text-xs">
              <dt className="text-muted-foreground">Mobile</dt>
              <dd className="font-mono">{student.mobileNorm ? formatPhoneDisplay(student.mobileNorm) : student.mobile || "—"}</dd>
              <dt className="text-muted-foreground">WhatsApp</dt>
              <dd className="font-mono">{student.whatsappNorm ? formatPhoneDisplay(student.whatsappNorm) : student.whatsapp || "—"}</dd>
              <dt className="text-muted-foreground">Email</dt>
              <dd className="break-all">{student.email || "—"}</dd>
              {student.alternateEmails.length > 0 && (
                <>
                  <dt className="text-muted-foreground">Merged emails</dt>
                  <dd className="break-all">{student.alternateEmails.join(", ")}</dd>
                </>
              )}
              {student.alternateNics.length > 0 && (
                <>
                  <dt className="text-muted-foreground">Other NICs</dt>
                  <dd className="font-mono">{student.alternateNics.join(", ")}</dd>
                </>
              )}
              <dt className="text-muted-foreground">Date of birth</dt>
              <dd>{student.dateOfBirth || (student.birthYear ? `Born ${student.birthYear}` : "—")}</dd>
              <dt className="text-muted-foreground">LMS Index</dt>
              <dd className="font-mono">{student.lmsStudentIndex || "—"}</dd>
              <dt className="text-muted-foreground">Address</dt>
              <dd>{student.address || "—"}</dd>
            </dl>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="border-border bg-background flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3">
          <div className="flex items-center gap-1.5">
            <Button type="button" size="sm" variant="outline" disabled={!hasPrev || saving} onClick={onPrev}>
              <ArrowUpIcon className="mr-1 size-3.5" />
              Prev
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={!hasNext || saving} onClick={onNext}>
              Next
              <ArrowDownIcon className="ml-1 size-3.5" />
            </Button>
          </div>

          <div className="flex items-center gap-2">
            {canEdit && (
              <>
                <Button type="button" size="sm" variant="secondary" disabled={saving} onClick={() => handleSave(false)}>
                  {saving ? <Loader2Icon className="mr-1.5 size-3.5 animate-spin" /> : null}
                  Save
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={saving}
                  onClick={() => handleSave(hasNext)}
                >
                  {saving ? <Loader2Icon className="mr-1.5 size-3.5 animate-spin" /> : null}
                  {hasNext ? "Save & Next" : "Save & Claim Next"}
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={onClaimNext} title="Claim next unassigned pending student">
                  Claim next
                </Button>
              </>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
