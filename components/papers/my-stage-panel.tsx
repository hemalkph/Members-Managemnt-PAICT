import { CheckIcon, ExternalLinkIcon, MessageSquareTextIcon, UsersIcon } from "lucide-react";
import { Avatar } from "@/components/fx/people";
import { ProgressRing } from "@/components/fx/ring";
import { StageCountdown } from "@/components/papers/stage-countdown";
import { FinalPaperPicker, type FinalCandidate } from "@/components/papers/final-paper";
import { NoteForm, type NoteItem } from "@/components/papers/paper-notes";
import { PaperFileUploader, StageFiles, type FileItem } from "@/components/papers/paper-files";
import { FinishStageButton, StageLinkDialog } from "@/components/papers/stage-controls";
import { RaiseBlocker } from "@/components/tasks/work-issues";
import { Button } from "@/components/ui/button";
import type { PaperStageName } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";

export type StageInput = {
  stageLabel: string;
  ownerName: string | null;
  done: boolean;
  /** Every file of that stage, the correct paper first. */
  files: FileItem[];
  link: string | null;
};

export type MyStage = {
  stageId: string;
  stage: PaperStageName;
  number: number;
  label: string;
  howTo: string;
  workDays: string | null;
  dueAt: string | null;
  dueDate: string | null;
  overdue: boolean;
  status: "in_progress" | "done";
  inputs: StageInput[];
  /** This stage takes uploads right now. */
  uploadOpen: boolean;
  myFiles: FileItem[];
  /** Whether one of my files is marked as the correct paper. */
  myMain: boolean;
  /** Names of the people on the next stages (told about files added after finishing). */
  nextOwners: string | null;
  myLink: string | null;
  /** Review stages: corrections are written in the system (or a marked PDF is uploaded). */
  review: boolean;
  /** How many corrections I wrote for this review stage. */
  myNotes: number;
  /** Reviewers' corrections this stage has to fix (type setting and hand over). */
  corrections: NoteItem[];
  /** Hand over: the WhatsApp groups the final PDFs are shared in. */
  groupLinks: { lms: string | null; physical: string | null } | null;
  taskId: string | null;
  logPages: boolean;
  /** This stage's place among the paper's stages that count, e.g. 3 of 10. */
  place: number;
  total: number;
  /** Reviewers (or a type setter whose review is skipped): the medium's final paper to pick. */
  finalPick: { medium: "si" | "en"; candidates: FinalCandidate[]; current: FileItem | null } | null;
  /** Hand over: the final papers the reviewers picked, per medium. */
  finals: { label: string; file: FileItem | null; pickerName: string | null }[] | null;
};

function Step({
  n,
  title,
  done,
  active,
  last = false,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  active: boolean;
  last?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className={cn("relative flex gap-3", !last && "pb-6")}>
      {/* line to the next step */}
      {!last && (
        <span
          aria-hidden
          className={cn(
            "absolute top-9 bottom-1 left-[calc(1rem-1px)] w-0.5 rounded-full",
            done ? "bg-emerald-500/60" : "bg-border",
          )}
        />
      )}
      <span
        className={cn(
          "relative flex size-8 shrink-0 items-center justify-center rounded-full font-mono text-sm font-semibold tabular-nums",
          done
            ? "bg-emerald-500 text-white"
            : active
              ? "bg-gradient-to-br from-[#0888F8] to-[#0838A8] text-white shadow-[0_0_0_5px_rgb(8_136_248/0.18)]"
              : "text-muted-foreground border-2",
        )}
      >
        {done ? <CheckIcon className="size-4" strokeWidth={3} aria-label="Done" /> : n}
      </span>
      <div className="min-w-0 flex-1 space-y-3">
        <p
          className={cn("text-[15px] leading-8 font-semibold", !done && !active && "text-muted-foreground font-medium")}
        >
          {title}
        </p>
        {children}
      </div>
    </li>
  );
}

/** The reviewers' corrections to fix, newest last. */
function Corrections({ notes }: { notes: NoteItem[] }) {
  return (
    <div className="space-y-2 rounded-xl bg-amber-500/10 p-3 ring-1 ring-amber-500/20">
      <p className="flex items-center gap-2 text-sm font-medium">
        <MessageSquareTextIcon className="size-4 text-amber-600 dark:text-amber-400" /> {notes.length} correction
        {notes.length === 1 ? "" : "s"} to fix
      </p>
      <ul className="space-y-2">
        {notes.map((n) => (
          <li key={n.id} className="text-sm">
            <span className="text-muted-foreground text-xs">
              {n.author}
              {n.stageLabel ? ` · ${n.stageLabel}` : ""} · {n.when}
            </span>
            <p className="whitespace-pre-line">{n.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * "Your stage" on a paper: for each stage the member owns, a clear
 * Get → Do → Finish flow with the files they need and the upload for their own work.
 */
export function MyStagePanel({ paperId, stage: s }: { paperId: string; stage: MyStage }) {
  const hasInput = s.inputs.some((i) => i.files.length > 0 || i.link);
  const myWorkSaved = Boolean(s.myFiles.length > 0 || s.myLink || s.myNotes > 0);
  const finished = s.status === "done";
  const needsWork = s.uploadOpen && !myWorkSaved;
  const handover = s.finals !== null;
  // A finished stage only shows its own files: add more and tell the next stages.
  const showInputs = (s.inputs.length > 0 || handover) && !finished;
  const finalsReady = handover && s.finals!.every((f) => f.file);
  const steps = showInputs ? 3 : 2;
  const stepsDone =
    (showInputs && (handover ? finalsReady : hasInput) ? 1 : 0) +
    (myWorkSaved || (handover && finalsReady) ? 1 : 0) +
    (finished ? 1 : 0);

  return (
    <section
      aria-label={`Your stage: ${s.label}`}
      className={cn(
        "bg-card min-w-0 overflow-hidden rounded-2xl border shadow-[0_12px_32px_-16px_rgb(8_56_168/0.35)]",
        s.overdue && !finished && "ring-destructive/40 ring-2",
      )}
    >
      <header
        className={cn(
          "relative flex items-start gap-4 px-5 py-5 text-white sm:px-6",
          finished
            ? "bg-gradient-to-br from-emerald-500 to-emerald-700"
            : s.overdue
              ? "bg-gradient-to-br from-rose-500 to-red-700"
              : "bg-[radial-gradient(120%_140%_at_0%_0%,#0a47c4_0%,#0838A8_55%,#062a80_100%)]",
        )}
      >
        <span
          aria-hidden
          className="absolute -top-10 -right-10 size-48 rounded-full bg-[radial-gradient(closest-side,rgb(255_255_255/0.25),transparent)]"
        />
        <div className="relative min-w-0 flex-1 space-y-1.5">
          <p className="text-sm text-white/80 tabular-nums">
            {finished ? "Your stage, done" : s.overdue ? "Your stage is late" : "Your turn"} · stage {s.place} of{" "}
            {s.total}
          </p>
          <h2 className="text-2xl font-semibold tracking-tight">{s.label}</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm text-white/85">
            {s.workDays && <span>{s.workDays}</span>}
            {s.nextOwners && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 py-0.5 pr-2.5 pl-0.5 ring-1 ring-white/20">
                <span className="flex -space-x-1.5">
                  {s.nextOwners.split(" and ").map((n) => (
                    <Avatar key={n} name={n} className="size-5 text-[9px] ring-1 ring-white/60" />
                  ))}
                </span>
                {finished ? "Handed to" : "Then to"} {s.nextOwners}
              </span>
            )}
            {!finished && (
              <StageCountdown
                dueAt={s.dueAt}
                dueDate={s.dueDate}
                status="in_progress"
                className="bg-white/20 text-white ring-1 ring-white/25"
              />
            )}
          </div>
        </div>
        <ProgressRing
          value={stepsDone / steps}
          size={64}
          stroke={6}
          className="relative"
          trackClassName="stroke-white/25"
          barClassName="stroke-white"
        >
          <span className="text-center text-xs leading-tight font-semibold tabular-nums">
            {stepsDone}/{steps}
            <span className="block text-[10px] font-normal text-white/80">steps</span>
          </span>
        </ProgressRing>
      </header>

      <div className="space-y-5 p-5 sm:p-6">
        <p className="text-muted-foreground max-w-prose text-sm">{s.howTo}</p>
        <ol className="min-w-0">
          {showInputs && (
            <Step
              n={1}
              title={handover ? "Get the final papers from the reviewers" : "Get the work from the stage before"}
              done={handover ? finalsReady : hasInput}
              active={handover ? !finalsReady : !hasInput}
            >
              {handover ? (
                <div className="grid min-w-0 gap-3">
                  {s.finals!.map((f) =>
                    f.file ? (
                      <div key={f.label} className="min-w-0 space-y-2">
                        <p className="text-sm">
                          Final {f.label} paper
                          {f.pickerName && <span className="text-muted-foreground"> · picked by {f.pickerName}</span>}
                        </p>
                        <StageFiles files={[{ ...f.file, isMain: true }]} paperId={paperId} />
                      </div>
                    ) : (
                      <p key={f.label} className="text-muted-foreground rounded-lg border border-dashed p-3 text-sm">
                        Final {f.label} paper: waiting for {f.pickerName ?? "the reviewer"} to pick it
                      </p>
                    ),
                  )}
                </div>
              ) : (
                <div className="grid min-w-0 gap-3">
                  {s.inputs.map((input) =>
                    input.files.length > 0 || input.link ? (
                      <div key={input.stageLabel} className="min-w-0 space-y-2">
                        {s.inputs.length > 1 && (
                          <p className="text-sm">
                            From {input.stageLabel}
                            {input.ownerName && <span className="text-muted-foreground"> · {input.ownerName}</span>}
                          </p>
                        )}
                        <StageFiles files={input.files} paperId={paperId} owner={input.ownerName} />
                        {input.link && (
                          <Button asChild size="sm" variant="outline">
                            <a href={input.link} target="_blank" rel="noreferrer">
                              <ExternalLinkIcon /> Open {input.stageLabel} link
                            </a>
                          </Button>
                        )}
                      </div>
                    ) : (
                      <p
                        key={input.stageLabel}
                        className="text-muted-foreground rounded-lg border border-dashed p-3 text-sm"
                      >
                        {input.stageLabel}
                        {input.ownerName ? ` (${input.ownerName})` : ""}:{" "}
                        {input.done ? "done, but no file was shared. Message them below" : "not finished yet"}
                      </p>
                    ),
                  )}
                </div>
              )}
              {s.corrections.length > 0 && <Corrections notes={s.corrections} />}
            </Step>
          )}

          <Step
            n={showInputs ? 2 : 1}
            title={
              finished
                ? "Your files"
                : s.review
                  ? "Write your corrections"
                  : handover
                    ? "Upload the final PDFs if they changed"
                    : s.uploadOpen
                      ? "Upload your work"
                      : "Your work"
            }
            done={myWorkSaved || (handover && finalsReady)}
            active={!myWorkSaved && (!finished || s.uploadOpen) && !(handover && finalsReady)}
          >
            <div className="space-y-3">
              {s.review && (
                <>
                  {s.myNotes > 0 && (
                    <p className="flex items-center gap-2 text-sm">
                      <MessageSquareTextIcon className="text-muted-foreground size-4" /> You sent {s.myNotes} correction
                      {s.myNotes === 1 ? "" : "s"}. They are under Corrections and notes
                    </p>
                  )}
                  {!finished && <NoteForm paperId={paperId} fixedStage={s.stage} />}
                  <p className="text-muted-foreground text-xs">
                    Or upload the paper with your marks on it, or the corrected paper
                  </p>
                </>
              )}
              <StageFiles files={s.myFiles} paperId={paperId} />
              {s.myFiles.length > 1 && !s.myMain && !handover && (
                <p className="text-sm text-amber-700 dark:text-warning">
                  Mark the correct paper so the next stages know which file to use
                </p>
              )}
              {s.uploadOpen && (
                <PaperFileUploader
                  paperId={paperId}
                  defaultStage={s.stage}
                  stages={[{ stage: s.stage, label: s.label }]}
                  mainStages={s.myMain ? [s.stage] : []}
                  tellNext={finished ? s.nextOwners : null}
                  buttonLabel={s.myFiles.length > 0 ? "Add more files" : s.review ? "Choose a file" : "Choose files"}
                />
              )}
              {!s.review && !handover && (
                <div className="flex flex-wrap items-center gap-2">
                  {s.myLink && (
                    <Button asChild size="sm" variant="outline">
                      <a href={s.myLink} target="_blank" rel="noreferrer">
                        <ExternalLinkIcon /> Open your link
                      </a>
                    </Button>
                  )}
                  <StageLinkDialog paperId={paperId} stageId={s.stageId} label={s.label} link={s.myLink} />
                </div>
              )}
              {s.groupLinks && (s.groupLinks.lms || s.groupLinks.physical) && (
                <div className="space-y-2 pt-1">
                  <p className="text-muted-foreground text-xs">Then share the final papers in the groups</p>
                  <div className="flex flex-wrap gap-2">
                    {s.groupLinks.lms && (
                      <Button asChild size="sm" variant="outline">
                        <a href={s.groupLinks.lms} target="_blank" rel="noreferrer">
                          <UsersIcon /> LMS admin group
                        </a>
                      </Button>
                    )}
                    {s.groupLinks.physical && (
                      <Button asChild size="sm" variant="outline">
                        <a href={s.groupLinks.physical} target="_blank" rel="noreferrer">
                          <UsersIcon /> Physical coordinator group
                        </a>
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </Step>

          <Step
            n={showInputs ? 3 : 2}
            title={
              finished
                ? s.finalPick
                  ? "Final paper picked"
                  : "Marked as done"
                : s.finalPick
                  ? "Pick the final paper and finish"
                  : "Mark your stage done"
            }
            last
            done={finished}
            active={!finished && (myWorkSaved || (handover && finalsReady))}
          >
            {s.finalPick && (s.finalPick.current || finished) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <p className="min-w-0 text-sm">
                  {s.finalPick.current ? (
                    <>
                      Final paper: <span className="font-medium">{s.finalPick.current.fileName}</span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">No final paper picked</span>
                  )}
                </p>
                {finished && (
                  <FinalPaperPicker
                    paperId={paperId}
                    medium={s.finalPick.medium}
                    candidates={s.finalPick.candidates}
                    current={s.finalPick.current?.id ?? null}
                    stageLabel={s.label}
                  />
                )}
              </div>
            )}
            {finished ? (
              <p className="text-muted-foreground text-sm">
                The next member has been told.{" "}
                {s.uploadOpen
                  ? s.nextOwners
                    ? `Forgot something? Add it above and ${s.nextOwners} will be told`
                    : "You can still add files above"
                  : ""}
              </p>
            ) : s.taskId ? (
              <div className="flex flex-wrap items-center gap-3">
                {s.finalPick ? (
                  <FinalPaperPicker
                    paperId={paperId}
                    medium={s.finalPick.medium}
                    candidates={s.finalPick.candidates}
                    current={s.finalPick.current?.id ?? null}
                    taskId={s.taskId}
                    stageLabel={s.label}
                    logPages={s.logPages}
                  />
                ) : (
                  <FinishStageButton
                    taskId={s.taskId}
                    label={s.label}
                    logPages={s.logPages}
                    needsFile={needsWork && !handover}
                  />
                )}
                <span className="text-muted-foreground text-xs">The next member gets it straight away</span>
                <RaiseBlocker target="stage" id={s.stageId} className="sm:ml-auto" />
              </div>
            ) : null}
          </Step>
        </ol>
      </div>
    </section>
  );
}
