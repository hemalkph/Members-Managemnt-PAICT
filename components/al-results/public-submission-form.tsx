"use client";

import { useState, useTransition } from "react";
import { ClipboardPasteIcon, ExternalLinkIcon, Loader2Icon, RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";
import { GradeTile } from "@/components/al-results/grade-tile";
import { Stamp } from "@/components/fx/stamp";
import { Button } from "@/components/ui/button";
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

export function PublicSubmissionForm({
  token,
  examYear,
  organisation,
}: {
  token: string;
  examYear: number;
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

    toast.success(`Filled ${parsed.fieldsDetected} fields from your doenets.lk result`);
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
      toast.error("Check your Z-score. It looks like 1.8452");
      return;
    }
    const parsedDr = districtRank.trim() === "" ? null : parseInt(districtRank.trim(), 10);
    const parsedIr = islandRank.trim() === "" ? null : parseInt(islandRank.trim(), 10);
    if (!consent) {
      toast.error(`Tick the box to let ${organisation} keep your result`);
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
      <section className="bg-card w-full max-w-xl rounded-2xl border p-5 text-center shadow-sm sm:p-6">
        <div className="flex justify-center py-4">
          <Stamp label="Sent" animate />
        </div>
        <h1 className="text-xl font-medium">Thank you, {studentName.trim().split(" ")[0]}</h1>
        <p className="text-muted-foreground mx-auto mt-2 max-w-sm text-sm">
          Your {examYear} A/L result reached {organisation}. The team will check it against doenets.lk. You don&apos;t need
          to send it again.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-x-4 gap-y-1 font-mono text-xs tabular-nums">
          <span>Index {examIndex}</span>
          {ictGrade && <span>ICT {ictGrade}</span>}
          {zScore && <span>Z {zScore}</span>}
          {districtRank && <span>DR {districtRank}</span>}
          {islandRank && <span>IR {islandRank}</span>}
        </div>
        <Button
          type="button"
          variant="outline"
          className="mt-6"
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
          Send another student&apos;s result
        </Button>
      </section>
    );
  }

  return (
    <section className="bg-card w-full max-w-xl rounded-2xl border p-5 shadow-sm sm:p-6">
      <header className="space-y-2">
        <h1 className="text-xl leading-snug font-medium text-balance">
          Share your {examYear} A/L result with {organisation}
        </h1>
        <p className="text-muted-foreground text-sm">
          We keep your result to track how our students did. The team checks every answer on doenets.lk
        </p>
      </header>

      <form onSubmit={handleSubmit} className="mt-6 space-y-8">
        <Step n={1} title="Your details">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="pub-name" label="Full name" required>
              <Input
                id="pub-name"
                required
                autoComplete="name"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
              />
            </Field>
            <Field id="pub-phone" label="WhatsApp or mobile" required>
              <Input
                id="pub-phone"
                required
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="07X XXX XXXX"
              />
            </Field>
            <Field id="pub-nic" label="NIC">
              <Input
                id="pub-nic"
                value={nic}
                onChange={(e) => setNic(e.target.value.toUpperCase())}
                placeholder="2007XXXXXXXX"
                className="font-mono"
              />
            </Field>
            <Field id="pub-email" label="LMS email" hint="Optional">
              <Input
                id="pub-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@gmail.com"
              />
            </Field>
            <Field id="pub-school" label="School">
              <Input id="pub-school" value={school} onChange={(e) => setSchool(e.target.value)} />
            </Field>
            <Field id="pub-district" label="District">
              <Select value={district || "__none__"} onValueChange={(v) => setDistrict(v === "__none__" ? "" : v)}>
                <SelectTrigger id="pub-district" className="w-full">
                  <SelectValue placeholder="Choose a district" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Choose a district</SelectItem>
                  {AL_DISTRICTS.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
        </Step>

        <Step n={2} title="Your result">
          <div className="space-y-3 rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="pub-paste" className="text-sm font-medium">
                <ClipboardPasteIcon className="text-muted-foreground size-4" />
                Paste from doenets.lk
              </Label>
              <a
                href={DOENETS_RESULTS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary inline-flex items-center gap-1 text-sm hover:underline"
              >
                Open doenets.lk
                <ExternalLinkIcon className="size-3.5" />
              </a>
            </div>
            <p className="text-muted-foreground text-xs">
              Optional and fastest. Select all on your result page, copy, and paste here to fill the form
            </p>
            <Textarea
              id="pub-paste"
              rows={3}
              value={rawPaste}
              className="max-h-32 overflow-y-auto font-mono text-xs"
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
              <Button type="button" size="sm" variant="outline" onClick={() => handleAutoParse(rawPaste)}>
                <RotateCcwIcon />
                Fill the form from this text
              </Button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="pub-idx" label="Index number" required>
              <Input
                id="pub-idx"
                required
                inputMode="numeric"
                value={examIndex}
                onChange={(e) => setExamIndex(e.target.value)}
                placeholder="1234567"
                className="font-mono"
              />
            </Field>
            <Field id="pub-stream" label="Stream">
              <Select value={stream || "__none__"} onValueChange={(v) => setStream(v === "__none__" ? "" : v)}>
                <SelectTrigger id="pub-stream" className="w-full">
                  <SelectValue placeholder="Choose a stream" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Choose a stream</SelectItem>
                  {AL_STREAMS.map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="space-y-2">
            <p className="text-sm">ICT grade</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="ICT grade">
              {["A", "B", "C", "S", "F", "AB"].map((g) => (
                <GradeTile
                  key={g}
                  grade={g}
                  size="lg"
                  label={`ICT ${g}`}
                  selected={ictGrade === g}
                  onSelect={() => selectIctGrade(g)}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm">Your three subjects</p>
            {subjects.map((subj, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Input
                  value={subj.name}
                  aria-label={`Subject ${idx + 1}`}
                  onChange={(e) =>
                    setSubjects((prev) => prev.map((s, i) => (i === idx ? { ...s, name: e.target.value } : s)))
                  }
                  placeholder={`Subject ${idx + 1}`}
                  className="min-w-0 flex-1"
                />
                <Select
                  value={subj.grade || "__none__"}
                  onValueChange={(v) => {
                    const g = v === "__none__" ? "" : v;
                    setSubjects((prev) => prev.map((s, i) => (i === idx ? { ...s, grade: g } : s)));
                    if (isIctSubjectName(subj.name)) setIctGrade(g);
                  }}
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
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <Field id="pub-z" label="Z-score">
              <Input
                id="pub-z"
                inputMode="decimal"
                value={zScore}
                onChange={(e) => setZScore(e.target.value)}
                placeholder="1.8452"
                className="font-mono"
              />
            </Field>
            <Field id="pub-dr" label="District rank">
              <Input
                id="pub-dr"
                inputMode="numeric"
                value={districtRank}
                onChange={(e) => setDistrictRank(e.target.value.replace(/\D/g, ""))}
                placeholder="14"
                className="font-mono"
              />
            </Field>
            <Field id="pub-ir" label="Island rank">
              <Input
                id="pub-ir"
                inputMode="numeric"
                value={islandRank}
                onChange={(e) => setIslandRank(e.target.value.replace(/\D/g, ""))}
                placeholder="285"
                className="font-mono"
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="pub-ge" label="General English">
              <Select value={generalEnglish || "__none__"} onValueChange={(v) => setGeneralEnglish(v === "__none__" ? "" : v)}>
                <SelectTrigger id="pub-ge" className="w-full font-mono">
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
            </Field>
            <Field id="pub-cgt" label="Common General Test">
              <Input
                id="pub-cgt"
                inputMode="numeric"
                value={commonGeneralTest}
                onChange={(e) => setCommonGeneralTest(e.target.value)}
                placeholder="072"
                className="font-mono"
              />
            </Field>
          </div>
        </Step>

        <Step n={3} title="Send">
          <Field id="pub-msg" label="A message for the team" hint="Optional">
            <Textarea
              id="pub-msg"
              rows={2}
              value={studentMessage}
              onChange={(e) => setStudentMessage(e.target.value)}
              placeholder="A thank-you, or the university you hope for"
            />
          </Field>

          <div className="flex items-start gap-3">
            <Checkbox id="pub-consent" checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" />
            <Label htmlFor="pub-consent" className="text-sm leading-snug font-normal">
              I agree that {organisation} may keep my A/L result to track how its students did
            </Label>
          </div>

          <Button type="submit" size="lg" className="h-12 w-full" disabled={submitting || !consent}>
            {submitting && <Loader2Icon className="animate-spin" />}
            Send my result
          </Button>
        </Step>
      </form>
    </section>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4">
      <legend className="mb-4 flex items-center gap-2.5 text-base font-medium">
        <span className="bg-muted text-muted-foreground inline-flex size-6 items-center justify-center rounded-full font-mono text-xs">
          {n}
        </span>
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

function Field({
  id,
  label,
  hint,
  required,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id} className="font-normal">
        {label}
        {required && <span className="text-muted-foreground text-xs">Required</span>}
        {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
      </Label>
      {children}
    </div>
  );
}
