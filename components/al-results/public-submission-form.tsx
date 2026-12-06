"use client";

import { useState, useTransition } from "react";
import {
  AwardIcon,
  CheckCircle2Icon,
  ClipboardPasteIcon,
  ExternalLinkIcon,
  Loader2Icon,
  SparklesIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { submitPublicAlResultAction } from "@/lib/actions/al-results";
import { parseDoenetsText } from "@/lib/al-results/parse-doenets";
import {
  AL_DISTRICTS,
  AL_GRADES,
  AL_STREAMS,
  DOENETS_RESULTS_URL,
  formatResultSummary,
  isIctSubjectName,
  type AlSubjectGrade,
} from "@/lib/al-results/types";
import { cn } from "@/lib/utils";

export function PublicSubmissionForm({
  token,
  examYear,
  title,
  organisation,
}: {
  token: string;
  examYear: number;
  title: string;
  organisation: string;
}) {
  const [rawPaste, setRawPaste] = useState("");
  const [studentName, setStudentName] = useState("");
  const [nic, setNic] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [school, setSchool] = useState("");
  const [district, setDistrict] = useState("");
  const [examIndex, setExamIndex] = useState("");
  const [stream, setStream] = useState("");
  const [ictGrade, setIctGrade] = useState("");
  const [subjects, setSubjects] = useState<AlSubjectGrade[]>([
    { name: "Information & Communication Technology", grade: "" },
    { name: "", grade: "" },
    { name: "", grade: "" },
  ]);
  const [generalEnglish, setGeneralEnglish] = useState("");
  const [commonGeneralTest, setCommonGeneralTest] = useState("");
  const [zScore, setZScore] = useState("");
  const [districtRank, setDistrictRank] = useState("");
  const [islandRank, setIslandRank] = useState("");
  const [studentMessage, setStudentMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, startSubmit] = useTransition();

  function handleAutoParse(text: string) {
    setRawPaste(text);
    const parsed = parseDoenetsText(text);
    if (parsed.fieldsDetected === 0) return;

    if (parsed.doeName && !studentName) setStudentName(parsed.doeName);
    if (parsed.nic && !nic) setNic(parsed.nic);
    if (parsed.examIndexNumber) setExamIndex(parsed.examIndexNumber);
    if (parsed.stream) setStream(parsed.stream);
    if (parsed.zScore !== null) setZScore(String(parsed.zScore));
    if (parsed.districtRank !== null) setDistrictRank(String(parsed.districtRank));
    if (parsed.islandRank !== null) setIslandRank(String(parsed.islandRank));
    if (parsed.generalEnglishGrade) setGeneralEnglish(parsed.generalEnglishGrade);
    if (parsed.commonGeneralTest) setCommonGeneralTest(parsed.commonGeneralTest);
    if (parsed.subjects.length > 0) {
      const next = [...parsed.subjects];
      while (next.length < 3) next.push({ name: "", grade: "" });
      setSubjects(next);
    }
    if (parsed.ictGrade) setIctGrade(parsed.ictGrade);

    toast.success(`Auto-filled ${parsed.fieldsDetected} fields from your doenets.lk paste!`);
  }

  function selectIctGrade(g: string) {
    const next = ictGrade === g ? "" : g;
    setIctGrade(next);
    setSubjects((prev) => {
      const idx = prev.findIndex((s) => isIctSubjectName(s.name));
      if (idx >= 0) return prev.map((s, i) => (i === idx ? { ...s, grade: next } : s));
      return [{ name: "Information & Communication Technology", grade: next }, ...prev.slice(0, 2)];
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanSubjects = subjects
      .map((s) => ({ name: s.name.trim(), grade: s.grade.trim().toUpperCase() }))
      .filter((s) => s.name && s.grade);

    const parsedZ = zScore.trim() === "" ? null : Number(zScore.trim());
    if (parsedZ !== null && (!Number.isFinite(parsedZ) || parsedZ < -5 || parsedZ > 5)) {
      toast.error("Please enter a valid Z-Score (e.g. 1.8452).");
      return;
    }
    const parsedDr = districtRank.trim() === "" ? null : parseInt(districtRank.trim(), 10);
    const parsedIr = islandRank.trim() === "" ? null : parseInt(islandRank.trim(), 10);
    if (!consent) {
      toast.error("Please tick the box to agree that PA ICT may keep your result.");
      return;
    }

    startSubmit(async () => {
      const res = await submitPublicAlResultAction({
        token,
        student_name: studentName.trim(),
        nic: nic.trim().toUpperCase(),
        phone: phone.trim(),
        email: email.trim(),
        school: school.trim(),
        district,
        exam_index_number: examIndex.trim(),
        stream,
        ict_grade: ictGrade as "" | "A" | "B" | "C" | "S" | "F" | "AB" | "W" | "X",
        subjects: cleanSubjects as { name: string; grade: "" | "A" | "B" | "C" | "S" | "F" | "AB" | "W" | "X" }[],
        general_english_grade: generalEnglish as "" | "A" | "B" | "C" | "S" | "F" | "AB" | "W" | "X",
        common_general_test: commonGeneralTest.trim(),
        z_score: parsedZ,
        district_rank: Number.isFinite(parsedDr) ? parsedDr : null,
        island_rank: Number.isFinite(parsedIr) ? parsedIr : null,
        result_summary: formatResultSummary(cleanSubjects),
        raw_result_paste: rawPaste,
        student_message: studentMessage.trim(),
        consent: true,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setSubmitted(true);
    });
  }

  if (submitted) {
    return (
      <Card className="w-full max-w-xl shadow-lg">
        <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
          <div className="bg-success/15 text-success flex size-14 items-center justify-center rounded-full">
            <CheckCircle2Icon className="size-8" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold">Thank you, {studentName.split(" ")[0]}! 🎉</h1>
            <p className="text-muted-foreground text-sm">
              Your {examYear} A/L result has been submitted to <strong>{organisation}</strong> for verification.
            </p>
          </div>
          <div className="bg-muted/40 flex flex-wrap justify-center gap-2 rounded-xl px-4 py-3 text-xs">
            <Badge variant="outline">Index: {examIndex}</Badge>
            {ictGrade && <Badge variant="success">ICT: {ictGrade}</Badge>}
            {zScore && <Badge variant="secondary">Z-Score: {zScore}</Badge>}
            {districtRank && <Badge variant="secondary">District Rank: #{districtRank}</Badge>}
            {islandRank && <Badge variant="secondary">Island Rank: #{islandRank}</Badge>}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setSubmitted(false);
              setStudentName("");
              setNic("");
              setPhone("");
              setExamIndex("");
              setIctGrade("");
              setZScore("");
              setDistrictRank("");
              setIslandRank("");
              setRawPaste("");
              setStudentMessage("");
            }}
          >
            Submit another student&apos;s result
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-2xl shadow-lg">
      <CardHeader className="border-border space-y-2 border-b">
        <div className="flex items-center gap-2.5">
          <div className="bg-primary text-primary-foreground flex size-10 items-center justify-center rounded-xl">
            <AwardIcon className="size-5" />
          </div>
          <div>
            <p className="text-muted-foreground text-xs font-medium">{organisation}</p>
            <CardTitle className="text-lg sm:text-xl">{title} — Student Submission</CardTitle>
          </div>
        </div>
        <CardDescription className="text-xs sm:text-sm">
          Share your official G.C.E. A/L result with the PA ICT team. All submissions are verified by our team before
          being published.
        </CardDescription>
      </CardHeader>

      <CardContent className="pt-5">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Optional quick paste from doenets.lk */}
          <div className="border-primary/25 bg-primary/5 space-y-2 rounded-xl border p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="pub-paste" className="flex items-center gap-1.5 text-xs font-semibold">
                <ClipboardPasteIcon className="text-primary size-3.5" />
                Fastest way: Copy &amp; paste your result from doenets.lk (Optional)
              </Label>
              <a
                href={DOENETS_RESULTS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary inline-flex items-center gap-1 text-xs font-medium hover:underline"
              >
                Open doenets.lk <ExternalLinkIcon className="size-3" />
              </a>
            </div>
            <Textarea
              id="pub-paste"
              rows={3}
              value={rawPaste}
              placeholder="Paste your copied doenets.lk result sheet here to auto-fill Index, Stream, ICT, Subjects, Z-Score & Ranks…"
              className="bg-background text-xs font-mono"
              onPaste={(e) => {
                const text = e.clipboardData.getData("text");
                if (text.trim()) {
                  e.preventDefault();
                  handleAutoParse(text);
                }
              }}
              onChange={(e) => setRawPaste(e.target.value)}
            />
            {rawPaste && (
              <Button type="button" size="sm" variant="secondary" onClick={() => handleAutoParse(rawPaste)}>
                <SparklesIcon className="mr-1.5 size-3.5" />
                Auto-fill form from pasted text
              </Button>
            )}
          </div>

          {/* Student Details */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wide">1. Your Details</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="pub-name">
                  Full Name <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="pub-name"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Your full name"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pub-phone">
                  WhatsApp / Mobile Number <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="pub-phone"
                  required
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="07X XXX XXXX"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pub-nic">NIC Number</Label>
                <Input
                  id="pub-nic"
                  value={nic}
                  onChange={(e) => setNic(e.target.value.toUpperCase())}
                  placeholder="2007XXXXXXXX"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pub-email">LMS Email (Optional)</Label>
                <Input
                  id="pub-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@gmail.com"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pub-school">School</Label>
                <Input
                  id="pub-school"
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                  placeholder="Your school name"
                />
              </div>
              <div className="space-y-1">
                <Label>District</Label>
                <Select value={district || "__none__"} onValueChange={(v) => setDistrict(v === "__none__" ? "" : v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select district" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Select district</SelectItem>
                    {AL_DISTRICTS.map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Exam Results */}
          <div className="space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide">2. Official A/L Result</h2>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="pub-idx">
                  Exam Index Number <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="pub-idx"
                  required
                  value={examIndex}
                  onChange={(e) => setExamIndex(e.target.value)}
                  placeholder="e.g. 1234567"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label>Subject Stream</Label>
                <Select value={stream || "__none__"} onValueChange={(v) => setStream(v === "__none__" ? "" : v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select stream" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Select stream</SelectItem>
                    {AL_STREAMS.map((st) => (
                      <SelectItem key={st} value={st}>
                        {st}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Your ICT Grade</Label>
              <div className="flex flex-wrap gap-2">
                {["A", "B", "C", "S", "F", "AB"].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => selectIctGrade(g)}
                    className={cn(
                      "min-w-12 rounded-lg border px-3.5 py-2 text-sm font-bold transition",
                      ictGrade === g
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border hover:bg-muted",
                    )}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>All 3 Core Subjects &amp; Grades</Label>
              {subjects.map((subj, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Input
                    value={subj.name}
                    onChange={(e) =>
                      setSubjects((prev) => prev.map((s, i) => (i === idx ? { ...s, name: e.target.value } : s)))
                    }
                    placeholder={`Subject ${idx + 1}`}
                    className="flex-1"
                  />
                  <Select
                    value={subj.grade || "__none__"}
                    onValueChange={(v) => {
                      const g = v === "__none__" ? "" : v;
                      setSubjects((prev) => prev.map((s, i) => (i === idx ? { ...s, grade: g } : s)));
                      if (isIctSubjectName(subj.name)) setIctGrade(g);
                    }}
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
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="pub-z">Z-Score</Label>
                <Input
                  id="pub-z"
                  inputMode="decimal"
                  value={zScore}
                  onChange={(e) => setZScore(e.target.value)}
                  placeholder="1.8452"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pub-dr">District Rank</Label>
                <Input
                  id="pub-dr"
                  inputMode="numeric"
                  value={districtRank}
                  onChange={(e) => setDistrictRank(e.target.value.replace(/\D/g, ""))}
                  placeholder="14"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pub-ir">Island Rank</Label>
                <Input
                  id="pub-ir"
                  inputMode="numeric"
                  value={islandRank}
                  onChange={(e) => setIslandRank(e.target.value.replace(/\D/g, ""))}
                  placeholder="285"
                  className="font-mono"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>General English</Label>
                <Select
                  value={generalEnglish || "__none__"}
                  onValueChange={(v) => setGeneralEnglish(v === "__none__" ? "" : v)}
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
                <Label htmlFor="pub-cgt">Common General Test</Label>
                <Input
                  id="pub-cgt"
                  value={commonGeneralTest}
                  onChange={(e) => setCommonGeneralTest(e.target.value)}
                  placeholder="e.g. 072"
                  className="font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="pub-msg">Message to Sir / PA ICT Team (Optional)</Label>
              <Textarea
                id="pub-msg"
                rows={2}
                value={studentMessage}
                onChange={(e) => setStudentMessage(e.target.value)}
                placeholder="Share a quick thank-you note or your dream university…"
              />
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <Checkbox id="pub-consent" checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" />
            <Label htmlFor="pub-consent" className="text-sm leading-snug font-normal">
              I agree that {organisation} may keep my A/L result to track how its students did.
            </Label>
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={submitting || !consent}>
            {submitting ? <Loader2Icon className="mr-2 size-4 animate-spin" /> : null}
            Submit My A/L Result
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
