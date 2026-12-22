"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useState, useTransition } from "react";
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  ClipboardPasteIcon,
  CopyIcon,
  ExternalLinkIcon,
  Loader2Icon,
  MessageCircleIcon,
  PhoneIcon,
  PlusIcon,
  RotateCcwIcon,
  SearchCheckIcon,
  Trash2Icon,
  Undo2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { CheckAgainButton } from "@/components/al-results/check-again-button";
import { GradeTile } from "@/components/al-results/grade-tile";
import { ResultSlip } from "@/components/al-results/result-slip";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { DoenetsHelper } from "@/components/al-results/use-doenets-helper";
import { markAlMessagedAction, saveAlStudentResultAction } from "@/lib/actions/al-results";
import { alCanBringBack, alCanCheckAgain } from "@/lib/al-results/check-again";
import { helperNic, helperResultProblem } from "@/lib/al-results/doenets-helper";
import { renderAlMessage } from "@/lib/al-results/message";
import { statusAfterGrade, type AlDrawerParts } from "@/lib/al-results/panel-rules";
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
  parts,
  hasPrev,
  hasNext,
  onClose,
  onPrev,
  onNext,
  onClaimNext,
  onSaved,
  onCheckAgain,
  onBringBack,
  checkingAgain = false,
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
  /** What this person may see and change (alVisibleParts(role).drawer). */
  parts: AlDrawerParts;
  hasPrev: boolean;
  hasNext: boolean;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onClaimNext: () => void;
  onSaved: (updated: Partial<AlStudent> & { id: string }, advance?: boolean) => void;
  /** A/L editors only: clear this saved result and send the student back to be checked again. */
  onCheckAgain?: () => Promise<boolean>;
  /** A/L editors only: undo that, while nothing newer has been saved. */
  onBringBack?: () => void;
  checkingAgain?: boolean;
  /** The doenets.lk helper userscript, when this browser has it. */
  helper: DoenetsHelper;
}) {
  const canEdit = parts.save;
  const router = useRouter();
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

  // Also read again when the result is sent back or brought back, by anyone, so an open form
  // never saves the cleared result over it.
  const syncKey = student ? `${student.id}:${alCanBringBack(student)}` : null;
  const [syncedKey, setSyncedKey] = useState<string | null>(null);
  if (student && syncKey !== syncedKey) {
    setSyncedKey(syncKey);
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
  } else if (!student && syncedKey !== null) {
    setSyncedKey(null);
  }

  const helperJob = student && helperNic(nic) ? { jobId: student.id, nic: helperNic(nic)!, year: examYear } : null;

  // Results from the doenets.lk tab land only on the student they were checked for.
  const onHelperMessage = useEffectEvent((msg: Parameters<Parameters<DoenetsHelper["subscribe"]>[0]>[0]) => {
    if (!student || msg.jobId !== student.id) {
      toast.info("A doenets.lk result came in for a student who isn't open, so it was left out");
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
    // A whole result box (it has an index number) is the truth: a "-" there means no rank, so clear old values.
    const wholeResult = Boolean(parsed.examIndexNumber);
    if (parsed.zScore !== null || wholeResult) setZScore(parsed.zScore !== null ? String(parsed.zScore) : "");
    if (parsed.districtRank !== null || wholeResult) setDistrictRank(parsed.districtRank !== null ? String(parsed.districtRank) : "");
    if (parsed.islandRank !== null || wholeResult) setIslandRank(parsed.islandRank !== null ? String(parsed.islandRank) : "");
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
      toast.warning("The pasted NIC isn't this student's NIC. Check it before saving");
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
    setCheckStatus((current) => statusAfterGrade(current, next));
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
      toast.error("Z-score must be between -5 and 5");
      return;
    }
    const parsedDr = districtRank.trim() === "" ? null : parseInt(districtRank.trim(), 10);
    if (parsedDr !== null && (!Number.isFinite(parsedDr) || parsedDr < 1)) {
      toast.error("District rank must be a whole number above 0");
      return;
    }
    const parsedIr = islandRank.trim() === "" ? null : parseInt(islandRank.trim(), 10);
    if (parsedIr !== null && (!Number.isFinite(parsedIr) || parsedIr < 1)) {
      toast.error("Island rank must be a whole number above 0");
      return;
    }

    const summary = formatResultSummary(cleanSubjects);
    // Checked on doenets.lk, or approved from the student's own form.
    const verified = checkStatus === "found" && (resultSource === "doenets_paste" || resultSource === "student_submission");
    const nextAssigned = assignedTo === "__none__" ? null : assignedTo;

    startSaving(async () => {
      const res = await saveAlStudentResultAction({
        student_id: student.id,
        // Helpers change results only: NIC, assignment and "verified" stay with the admins.
        ...(parts.nic ? { nic: nic.trim() } : {}),
        ...(parts.assign ? { assigned_to: nextAssigned } : {}),
        check_status: checkStatus,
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
        result_verified: parts.verified && verified,
        consent,
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success("Saved");
      onSaved(
        {
          id: student.id,
          ...(parts.nic ? { nic: nic.trim().toUpperCase() } : {}),
          checkStatus: !parts.assign && checkStatus === "pending" ? "in_progress" : checkStatus,
          ...(parts.assign ? { assignedTo: nextAssigned } : {}),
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
      if (!res.ok || !res.data) return;
      onSaved({ id, messagedAt: res.data.messagedAt, lastContactedAt: res.data.messagedAt });
      // The action does not revalidate, and coming back to an old list would offer this student again.
      router.refresh();
    });
  }

  const meta = [
    student.school || "School not listed",
    student.district,
    SHY_META[student.shyBucket].label,
    student.nicStatus === "valid" ? "NIC ok" : NIC_STATUS_META[student.nicStatus].label,
    student.mergedCount > 1 ? `${student.mergedCount} accounts merged` : "",
  ].filter(Boolean);
  const fieldLabel = "text-muted-foreground text-xs font-normal";

  return (
    <Sheet open={Boolean(student)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
        <SheetHeader className="border-b px-5 py-4 pr-12">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <SheetTitle className="text-lg leading-snug font-medium">{student.fullName}</SheetTitle>
              <SheetDescription className="text-xs">{meta.join(" · ")}</SheetDescription>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <span className="text-muted-foreground mr-1 text-xs tabular-nums">{positionLabel}</span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8"
                aria-label="Previous student"
                disabled={!hasPrev || saving}
                onClick={onPrev}
              >
                <ChevronUpIcon />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8"
                aria-label={hasNext ? "Next student" : "Claim the next student"}
                title={hasNext ? "Next student" : "Claim the next student"}
                disabled={saving || (!hasNext && !canEdit)}
                onClick={hasNext ? onNext : onClaimNext}
              >
                <ChevronDownIcon />
              </Button>
            </div>
          </div>
        </SheetHeader>

        <div className="flex-1 space-y-8 overflow-y-auto px-5 py-5">
          <Step n={1} title="Look up">
            <div className="flex flex-wrap gap-2">
              {helper.version ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={!helperJob}
                  title={helperJob ? "Fills in the doenets.lk tab for this student" : "This student has no usable NIC"}
                  onClick={() => helperJob && helper.check(helperJob)}
                >
                  <SearchCheckIcon />
                  Check on doenets.lk
                </Button>
              ) : (
                <Button type="button" size="sm" asChild>
                  <a href={DOENETS_RESULTS_URL} target="_blank" rel="noopener noreferrer">
                    <ExternalLinkIcon />
                    Open doenets.lk
                  </a>
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!nic}
                onClick={() => {
                  void navigator.clipboard?.writeText(nic);
                  toast.success("NIC copied");
                }}
              >
                <CopyIcon />
                Copy NIC
              </Button>
              {contactWa && parts.whatsapp && (
                <Button type="button" size="sm" variant="outline" asChild>
                  <a href={alWhatsAppUrl(contactWa, waMessage)} target="_blank" rel="noopener noreferrer" onClick={markMessaged}>
                    <MessageCircleIcon />
                    {congrats ? "Send congrats" : student.messagedAt ? "Message again" : "Ask for results"}
                  </a>
                </Button>
              )}
              {(student.mobile || student.whatsapp) && (
                <Button type="button" size="sm" variant="outline" asChild>
                  <a href={`tel:${(student.mobile || student.whatsapp).replace(/\D/g, "")}`}>
                    <PhoneIcon />
                    Call
                  </a>
                </Button>
              )}
            </div>

            {canEdit && (
              <div className="space-y-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="doenets-paste" className="text-sm font-medium">
                    <ClipboardPasteIcon className="text-muted-foreground size-4" />
                    Paste a result
                  </Label>
                  {rawPaste && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      onClick={() => applyParsedText(rawPaste)}
                    >
                      <RotateCcwIcon />
                      Read again
                    </Button>
                  )}
                </div>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  size="sm"
                  value={pasteFrom}
                  onValueChange={(v) => v && setPasteFrom(v as typeof pasteFrom)}
                  aria-label="Where the pasted text is from"
                >
                  <ToggleGroupItem value="doenets_paste" className="px-3">
                    From doenets.lk
                  </ToggleGroupItem>
                  <ToggleGroupItem value="whatsapp_reply" className="px-3">
                    Student&apos;s WhatsApp reply
                  </ToggleGroupItem>
                </ToggleGroup>
                <Textarea
                  id="doenets-paste"
                  rows={3}
                  value={rawPaste}
                  placeholder={
                    pasteFrom === "whatsapp_reply"
                      ? "Copy the student's reply from WhatsApp and paste it here"
                      : "On doenets.lk press Ctrl+A, then Ctrl+C, then paste here"
                  }
                  className="max-h-32 overflow-y-auto font-mono text-xs"
                  onPaste={(e) => {
                    const text = e.clipboardData.getData("text");
                    if (text.trim()) {
                      e.preventDefault();
                      applyParsedText(text);
                    }
                  }}
                  onChange={(e) => setRawPaste(e.target.value)}
                />
                {lastParse?.nicMismatch && (
                  <p className="bg-destructive/10 text-destructive flex items-start gap-2 rounded-lg p-3 text-sm">
                    <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                    The pasted NIC{lastParse.nic ? ` (${lastParse.nic})` : ""} isn&apos;t this student&apos;s NIC. Check it
                    before saving
                  </p>
                )}
                {lastParse && lastParse.fieldsDetected > 0 && !lastParse.nicMismatch && (
                  <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <CheckIcon className="text-success size-4" />
                    <span className="text-foreground">Filled in</span>
                    <span className="font-mono tabular-nums">
                      {[
                        lastParse.examIndexNumber && `Index ${lastParse.examIndexNumber}`,
                        lastParse.ictGrade && `ICT ${lastParse.ictGrade}`,
                        lastParse.zScore !== null && `Z ${lastParse.zScore.toFixed(4)}`,
                        lastParse.districtRank !== null && `DR ${lastParse.districtRank}`,
                        lastParse.islandRank !== null && `IR ${lastParse.islandRank}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </p>
                )}
              </div>
            )}
          </Step>

          <Step n={2} title="Result slip">
            <ResultSlip
              indexNumber={examIndex.trim()}
              stream={stream}
              ictGrade={ictGrade}
              subjects={subjects}
              generalEnglishGrade={generalEnglish}
              commonGeneralTest={commonGeneralTest.trim()}
              zScore={zScore.trim()}
              districtRank={districtRank.trim()}
              islandRank={islandRank.trim()}
            />

            <Collapsible key={student.id} defaultOpen={canEdit && !isResultRecorded(student)} className="group/edit">
              <CollapsibleTrigger asChild>
                <Button type="button" variant="ghost" size="sm" className="text-muted-foreground -ml-2 h-8 px-2">
                  <ChevronRightIcon className="transition-transform group-data-[state=open]/edit:rotate-90" />
                  {canEdit ? "Edit the result by hand" : "Result details"}
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-4 pt-3">
                <div className="space-y-2">
                  <Label className={fieldLabel}>ICT grade</Label>
                  <div className="flex flex-wrap gap-2">
                    {["A", "B", "C", "S", "F", "AB"].map((g) => (
                      <GradeTile
                        key={g}
                        grade={g}
                        size="md"
                        label={`ICT ${g}`}
                        selected={ictGrade === g}
                        disabled={!canEdit}
                        onSelect={() => handleIctGradeSelect(g)}
                      />
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="al-index" className={fieldLabel}>
                      Index number
                    </Label>
                    <Input
                      id="al-index"
                      value={examIndex}
                      disabled={!canEdit}
                      onChange={(e) => setExamIndex(e.target.value)}
                      placeholder="1234567"
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className={fieldLabel}>Stream</Label>
                    <Select
                      value={AL_STREAMS.includes(stream as (typeof AL_STREAMS)[number]) ? stream : stream ? "__custom__" : "__none__"}
                      onValueChange={(v) => {
                        if (v === "__none__") setStream("");
                        else if (v !== "__custom__") setStream(v);
                      }}
                      disabled={!canEdit}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Choose a stream" />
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
                  <div className="space-y-2">
                    <Label htmlFor="al-zscore" className={fieldLabel}>
                      Z-score
                    </Label>
                    <Input
                      id="al-zscore"
                      inputMode="decimal"
                      value={zScore}
                      disabled={!canEdit}
                      onChange={(e) => setZScore(e.target.value)}
                      placeholder="None"
                      className="font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="al-dr" className={fieldLabel}>
                      District rank
                    </Label>
                    <Input
                      id="al-dr"
                      inputMode="numeric"
                      value={districtRank}
                      disabled={!canEdit}
                      onChange={(e) => setDistrictRank(e.target.value.replace(/\D/g, ""))}
                      placeholder="None"
                      className="font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="al-ir" className={fieldLabel}>
                      Island rank
                    </Label>
                    <Input
                      id="al-ir"
                      inputMode="numeric"
                      value={islandRank}
                      disabled={!canEdit}
                      onChange={(e) => setIslandRank(e.target.value.replace(/\D/g, ""))}
                      placeholder="None"
                      className="font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className={fieldLabel}>Subjects</Label>
                    {canEdit && subjects.length < 6 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => setSubjects((prev) => [...prev, { name: "", grade: "" }])}
                      >
                        <PlusIcon />
                        Add subject
                      </Button>
                    )}
                  </div>
                  {subjects.map((subj, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <Input
                        value={subj.name}
                        disabled={!canEdit}
                        onChange={(e) => updateSubject(idx, { name: e.target.value })}
                        placeholder={`Subject ${idx + 1}`}
                        aria-label={`Subject ${idx + 1}`}
                        className="flex-1 text-sm"
                      />
                      <Select
                        value={subj.grade || "__none__"}
                        onValueChange={(v) => updateSubject(idx, { grade: v === "__none__" ? "" : v })}
                        disabled={!canEdit}
                      >
                        <SelectTrigger className="w-20 font-mono" aria-label={`Subject ${idx + 1} grade`}>
                          <SelectValue placeholder="–" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">–</SelectItem>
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
                          aria-label={`Remove subject ${idx + 1}`}
                          onClick={() => setSubjects((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2Icon />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-2">
                    <Label className={fieldLabel}>General English</Label>
                    <Select
                      value={generalEnglish || "__none__"}
                      onValueChange={(v) => setGeneralEnglish(v === "__none__" ? "" : v)}
                      disabled={!canEdit}
                    >
                      <SelectTrigger className="w-full font-mono">
                        <SelectValue placeholder="–" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">–</SelectItem>
                        {AL_GRADES.map((g) => (
                          <SelectItem key={g} value={g}>
                            {g}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="al-cgt" className={fieldLabel}>
                      Common General Test
                    </Label>
                    <Input
                      id="al-cgt"
                      value={commonGeneralTest}
                      disabled={!canEdit}
                      onChange={(e) => setCommonGeneralTest(e.target.value)}
                      placeholder="072"
                      className="font-mono"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="al-doename" className={fieldLabel}>
                      Name on the result sheet
                    </Label>
                    <Input
                      id="al-doename"
                      value={doeName}
                      disabled={!canEdit}
                      onChange={(e) => setDoeName(e.target.value)}
                    />
                  </div>
                </div>
              </CollapsibleContent>
            </Collapsible>
          </Step>

          <Step n={3} title="Status and notes">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={checkStatus}
              disabled={!canEdit}
              onValueChange={(v) => v && setCheckStatus(v as AlCheckStatus)}
              aria-label="Checking status"
              className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {QUICK_STATUSES.map((key) => (
                <ToggleGroupItem
                  key={key}
                  value={key}
                  title={CHECK_STATUS_META[key].label}
                  className="data-[state=on]:border-primary/40 data-[state=on]:bg-primary/10 data-[state=on]:text-primary w-full rounded-md first:rounded-md last:rounded-md data-[variant=outline]:border-l"
                >
                  {CHECK_STATUS_META[key].shortLabel}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            {(parts.nic || parts.assign) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="al-nic" className={fieldLabel}>
                  NIC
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
              <div className="space-y-2">
                <Label className={fieldLabel}>Assigned to</Label>
                <Select value={assignedTo} onValueChange={setAssignedTo} disabled={!canEdit}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Not assigned" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Not assigned</SelectItem>
                    {team.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.fullName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="al-notes" className={fieldLabel}>
                Notes
              </Label>
              <Textarea
                id="al-notes"
                rows={2}
                value={notes}
                disabled={!canEdit}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="When you called, university plans, a wrong NIC"
              />
            </div>
          </Step>

          <Collapsible className="group/details border-t pt-4">
            <CollapsibleTrigger asChild>
              <Button type="button" variant="ghost" size="sm" className="text-muted-foreground -ml-2 h-8 px-2">
                <ChevronRightIcon className="transition-transform group-data-[state=open]/details:rotate-90" />
                Student details
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-4 pt-3">
              <dl className="grid grid-cols-5 gap-2">
                {(
                  [
                    ["Enrolments", student.enrollments],
                    ["Live", student.liveSessions],
                    ["Recordings", student.recordingsWatched],
                    ["Hours", student.studyHours],
                    ["Papers", student.papersWritten],
                  ] as const
                ).map(([label, val]) => (
                  <div key={label} className="bg-muted/50 rounded-lg px-2 py-2">
                    <dd className="font-mono text-base tabular-nums">{val}</dd>
                    <dt className="text-muted-foreground truncate text-xs">{label}</dt>
                  </div>
                ))}
              </dl>
              <dl className="grid grid-cols-[112px_1fr] gap-x-3 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Mobile</dt>
                <dd className="font-mono">
                  {student.mobileNorm ? formatPhoneDisplay(student.mobileNorm) : student.mobile || "Not given"}
                </dd>
                <dt className="text-muted-foreground">WhatsApp</dt>
                <dd className="font-mono">
                  {student.whatsappNorm ? formatPhoneDisplay(student.whatsappNorm) : student.whatsapp || "Not given"}
                </dd>
                <dt className="text-muted-foreground">Email</dt>
                <dd className="break-all">{student.email || "Not given"}</dd>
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
                <dd>{student.dateOfBirth || (student.birthYear ? `Born ${student.birthYear}` : "Not given")}</dd>
                <dt className="text-muted-foreground">LMS index</dt>
                <dd className="font-mono">{student.lmsStudentIndex || "Not given"}</dd>
                {student.institute && (
                  <>
                    <dt className="text-muted-foreground">Institute</dt>
                    <dd>{student.institute}</dd>
                  </>
                )}
                <dt className="text-muted-foreground">Address</dt>
                <dd>{student.address || "Not given"}</dd>
              </dl>
            </CollapsibleContent>
          </Collapsible>
        </div>

        {canEdit && (
          <div className="bg-background flex flex-wrap items-center justify-between gap-3 border-t p-4">
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <Checkbox
                id="al-consent"
                checked={consent}
                disabled={Boolean(student.consentAt)}
                onCheckedChange={(v) => setConsent(v === true)}
                className="mt-0.5"
              />
              <Label htmlFor="al-consent" className="text-xs leading-snug font-normal">
                The student agreed we may keep this result
                {student.consentAt ? `, since ${new Date(student.consentAt).toLocaleDateString()}` : ""}
              </Label>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {onCheckAgain && alCanCheckAgain(student) && (
                <CheckAgainButton
                  names={[student.fullName]}
                  busy={checkingAgain || saving}
                  onConfirm={onCheckAgain}
                />
              )}
              {onBringBack && alCanBringBack(student) && (
                <Button
                  type="button"
                  variant="outline"
                  aria-label="Bring back the old result"
                  disabled={checkingAgain || saving}
                  onClick={onBringBack}
                >
                  <Undo2Icon />
                  Bring back
                </Button>
              )}
              <Button type="button" variant="outline" disabled={saving} onClick={() => handleSave(false)}>
                Save
              </Button>
              <Button type="button" disabled={saving} onClick={() => handleSave(true)}>
                {saving && <Loader2Icon className="animate-spin" />}
                {hasNext ? "Save & next" : "Save & claim next"}
              </Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** One numbered step of the panel. */
function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4" aria-labelledby={`al-step-${n}`}>
      <h3 id={`al-step-${n}`} className="flex items-center gap-2.5 text-sm font-medium">
        <span className="bg-muted text-muted-foreground inline-flex size-6 items-center justify-center rounded-full font-mono text-xs">
          {n}
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}
