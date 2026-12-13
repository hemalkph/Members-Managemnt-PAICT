"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileUpload } from "@/components/aceternity/file-upload";
import { MultiStepLoader } from "@/components/aceternity/multi-step-loader";
import { StepSheet } from "@/components/class-desk/step-sheet";
import Stepper, { type StepState } from "@/components/reactbits/stepper";
import { ChangeTable, type UploadChoices } from "@/components/student-details/change-table";
import { DETAILS_FILES } from "@/components/student-details/empty-folder";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { getSavedStudentsAction, importDetailsAction } from "@/lib/actions/student-details";
import { todayISO } from "@/lib/core/month";
import {
  inChunks,
  planImport,
  sameNames,
  toImportRow,
  toSave,
  type ImportOutcome,
  type ImportPlan,
  type ToSend,
} from "@/lib/marks/details-import";
import { parseDetailsFile, type DetailsFile } from "@/lib/marks/parse-details";

const STEPS = ["File", "Years", "Changes"];
const OFFLINE = "The connection dropped. Nothing is lost, try again to carry on.";
const count = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "student" : "students"}`;

/** Chunks still to send, and the answers so far, so a dropped connection carries on from where it stopped. */
type Job = { save: boolean; chunks: ToSend[][]; at: number; outcomes: ImportOutcome[]; error: string | null };

/** "Add 12 students", "Add 12 and fill in 5", "Fill in 5 students". */
function saveLabel(plan: ImportPlan, useFile: boolean, held: number) {
  const parts = [
    ["add", plan.fresh.length - held],
    ["fill in", plan.filled.length],
    ["change", useFile ? plan.different.length : 0],
  ].filter(([, n]) => n) as [string, number][];
  if (!parts.length) return "Update papers written";
  const text =
    parts.length === 1
      ? `${parts[0][0]} ${count(parts[0][1])}`
      : parts.map(([verb, n]) => `${verb} ${n.toLocaleString("en-US")}`).join(parts.length === 2 ? " and " : ", ");
  return text[0].toUpperCase() + text.slice(1);
}

const NO_CHOICE: UploadChoices = { same: new Map(), ticked: new Set(), useFile: false };

/**
 * The LMS file, small or full, as often as every day: choose it, choose the exam years, read what changes,
 * then save. New students are added, and students saved already keep their details.
 */
export function UploadDialog({ initialFile, onClose }: { initialFile: File | null; onClose: () => void }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [details, setDetails] = useState<DetailsFile | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [years, setYears] = useState<number[]>([]);
  const [step, setStep] = useState(0);
  const [job, setJob] = useState<Job | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [choices, setChoices] = useState(NO_CHOICE);
  /** Some students may have been saved, even if the rest failed, so the list must refresh on close. */
  const touched = useRef(false);
  const running = Boolean(job && !job.error);
  const saving = running && job!.save;

  const read = async (f: File) => {
    setFile(f);
    setDetails(null);
    setFileError(null);
    try {
      const parsed = await parseDetailsFile(f.name, await f.arrayBuffer());
      if (!parsed.rows.length) {
        setFileError(parsed.problems[0] ?? "There are no students in this file");
        return;
      }
      // Students whose exam is over are left out unless someone ticks their year.
      const thisYear = Number(todayISO().slice(0, 4));
      const current = parsed.years.map((y) => y.year).filter((y) => y >= thisYear);
      setYears(current.length ? current : parsed.years.map((y) => y.year));
      setDetails(parsed);
      setStep(1);
    } catch (e) {
      setFileError(e instanceof Error ? e.message : "This file could not be read");
    }
  };

  // A file dropped on the empty page arrives with the dialog.
  const started = useRef(false);
  useEffect(() => {
    if (!initialFile || started.current) return;
    started.current = true;
    void read(initialFile);
  }, [initialFile]);

  const close = () => {
    if (touched.current) router.refresh();
    onClose();
  };

  const rows = details?.rows.filter((r) => years.includes(r.year)) ?? [];

  const run = async (from: Job) => {
    let current: Job = { ...from, error: null };
    if (current.save) touched.current = true;
    setJob(current);
    while (current.at < current.chunks.length) {
      const res = await importDetailsAction({
        rows: current.chunks[current.at].map(toImportRow),
        save: current.save,
      }).catch(() => ({ ok: false as const, error: OFFLINE }));
      if (!res.ok) {
        setJob({ ...current, error: res.error });
        return;
      }
      current = { ...current, at: current.at + 1, outcomes: [...current.outcomes, ...(res.data ?? [])] };
      setJob(current);
    }
    if (!current.save) {
      const next = planImport(rows, current.outcomes);
      let same: UploadChoices["same"] = NO_CHOICE.same;
      if (next.fresh.length) {
        const saved = await getSavedStudentsAction([...new Set(next.fresh.map((r) => r.year))]).catch(() => ({
          ok: false as const,
          error: OFFLINE,
        }));
        if (!saved.ok) {
          setJob({ ...current, error: saved.error });
          return;
        }
        same = sameNames(next.fresh, saved.data ?? []);
      }
      setJob(null);
      setChoices({ ...NO_CHOICE, same });
      setPlan(next);
      return;
    }
    setJob(null);
    const held = new Set(current.outcomes.filter((o) => o.outcome === "look").map((o) => o.row_no));
    const fresh = new Set(plan?.fresh.map((r) => r.rowNo));
    const sent = current.chunks.flat().filter((s) => !held.has(s.row.rowNo));
    const added = sent.filter((s) => fresh.has(s.row.rowNo)).length;
    toast.success(added ? `${count(added)} added` : `${count(sent.length)} updated`, {
      description: held.size
        ? `${count(held.size)} changed meanwhile and were not saved`
        : added
          ? `${(plan?.saved ?? 0).toLocaleString("en-US")} were saved already`
          : undefined,
    });
    close();
  };
  const start = (save: boolean, list: ToSend[]) =>
    run({ save, chunks: inChunks(list), at: 0, outcomes: [], error: null });

  const held = new Set([...choices.same.keys()].filter((no) => !choices.ticked.has(no)));
  const list = plan ? toSave(plan, choices.useFile, held) : [];
  const problems = details?.problems ?? [];

  return (
    <StepSheet
      open
      onOpenChange={(open) => {
        if (open || saving) return;
        close();
      }}
      title="Upload details"
      description="Choose the LMS file, choose the exam years, then read the changes before saving"
      className="sm:max-w-2xl"
    >
      <div className="space-y-5">
        <div className="space-y-2">
          <Stepper
            compact
            steps={STEPS.map((label, i) => ({
              key: label,
              label,
              state: (i < step ? "done" : i === step ? "active" : "waiting") satisfies StepState,
            }))}
          />
          <div className="text-muted-foreground flex justify-between text-xs" aria-hidden>
            {STEPS.map((s, i) => (
              <span key={s} className={i === step ? "text-foreground font-medium" : undefined}>
                {s}
              </span>
            ))}
          </div>
        </div>

        {step === 0 && (
          <div className="space-y-3">
            <FileUpload
              accept={DETAILS_FILES}
              file={file}
              onFile={read}
              hint="Excel or CSV. It is read on this device, and nothing is saved yet."
            />
            {fileError && (
              <p role="alert" className="text-destructive text-sm">
                {fileError}
              </p>
            )}
          </div>
        )}

        {step === 1 && details && (
          <>
            <fieldset>
              <legend className="mb-3 text-sm font-medium">Which exam years should be updated?</legend>
              <div className="divide-y rounded-xl border">
                {details.years.map((y) => (
                  <label
                    key={y.year}
                    className="hover:bg-muted/40 flex min-h-12 cursor-pointer items-center gap-3 px-4 text-sm"
                  >
                    <Checkbox
                      checked={years.includes(y.year)}
                      onCheckedChange={(on) => setYears(on ? [...years, y.year] : years.filter((v) => v !== y.year))}
                    />
                    <span className="font-medium">{y.year} A/L</span>
                    <span className="ml-auto font-mono tabular-nums">{y.count.toLocaleString("en-US")}</span>
                    <span className="text-muted-foreground w-24 text-right text-xs">
                      {y.noId ? `${y.noId.toLocaleString("en-US")} no ID` : "all have IDs"}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {details.repeats > 0 && (
              <p className="text-muted-foreground text-sm">
                Students listed for more than one class are counted once.
              </p>
            )}
            {!details.hasIds && (
              <p className="text-sm">
                This file has no student ID column. IDs already saved are kept, and new students are added without one.
              </p>
            )}
            <div className="flex justify-between gap-2">
              <Button variant="ghost" onClick={() => setStep(0)}>
                Back
              </Button>
              <Button
                disabled={!rows.length}
                onClick={() => {
                  setPlan(null);
                  setStep(2);
                  void start(false, rows.map((row) => ({ row })));
                }}
              >
                Check {count(rows.length)}
              </Button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            {job ? (
              <MultiStepLoader
                key={String(job.save)}
                value={job.at}
                failed={Boolean(job.error)}
                steps={[
                  ...job.chunks.map((_, i) => {
                    const done = job.chunks.slice(0, i + 1).reduce((n, c) => n + c.length, 0);
                    const all = job.chunks.reduce((n, c) => n + c.length, 0);
                    return `${job.save ? "Saving" : "Checking"} ${done.toLocaleString("en-US")} of ${all.toLocaleString("en-US")}`;
                  }),
                  "Finishing",
                ]}
              />
            ) : (
              plan && (
                <ChangeTable
                  plan={plan}
                  problems={problems}
                  choices={choices}
                  onTick={(rowNo, on) => {
                    const ticked = new Set(choices.ticked);
                    if (on) ticked.add(rowNo);
                    else ticked.delete(rowNo);
                    setChoices({ ...choices, ticked });
                  }}
                  onUseFile={(useFile) => setChoices({ ...choices, useFile })}
                />
              )
            )}
            {job?.error && (
              <p role="alert" className="text-destructive text-sm">
                {job.error}
              </p>
            )}
            <div className="flex justify-between gap-2">
              <Button
                variant="ghost"
                disabled={running}
                onClick={() => {
                  setJob(null);
                  setPlan(null);
                  setStep(1);
                }}
              >
                Back
              </Button>
              {job?.error ? (
                <Button onClick={() => void run(job)}>Try again</Button>
              ) : list.length || !plan ? (
                <Button disabled={running || !plan} onClick={() => void start(true, list)}>
                  {plan ? saveLabel(plan, choices.useFile, held.size) : "Save"}
                </Button>
              ) : (
                <Button onClick={close}>Nothing new, close</Button>
              )}
            </div>
          </>
        )}
      </div>
    </StepSheet>
  );
}
