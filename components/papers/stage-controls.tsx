"use client";

import { AssigneeSuggestions } from "@/components/team/assignee-suggestions";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CheckIcon, LinkIcon, Loader2Icon, PencilIcon, SkipForwardIcon } from "lucide-react";
import { toast } from "sonner";
import { stamp } from "@/components/fx/stamp";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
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
import { DayOffWarning } from "@/components/team/day-off-warning";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import type { PaperStageName } from "@/lib/supabase/database.types";
import { PRE_EXAM_STAGES } from "@/lib/papers";
import { fromColomboISO, toColomboISO } from "@/lib/papers/times";
import { awayOn, nextWorkingDay, type DayOff } from "@/lib/team/availability";
import { setGroupLinksAction, setStageLinkAction, updatePaperStageAction } from "@/lib/actions/papers";
import { setTaskStatusAction } from "@/lib/actions/tasks";
import type { ActionResult } from "@/lib/core/action-result";

const NONE = "none";

/**
 * The stage owner finishes their stage (marks the stage task done). If they
 * haven't shared a file or link yet, they're asked first – the next member
 * needs it.
 */
export function FinishStageButton({
  taskId,
  label,
  logPages = false,
  needsFile = false,
}: {
  taskId: string;
  label: string;
  logPages?: boolean;
  needsFile?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);

  const finish = () =>
    startTransition(async () => {
      const result = await setTaskStatusAction({ id: taskId, status: "done" });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      stamp("Done", label);
      if (logPages) {
        // Paid per page: a ready-made work entry is waiting in My work.
        toast.success(`${label} done – add your page count to get paid`, {
          action: { label: "Add pages", onClick: () => router.push("/work") },
          duration: 10_000,
        });
      } else {
        toast.success(`${label} done – the next member has been told`);
      }
      router.refresh();
    });

  return (
    <>
      <Button
        disabled={pending}
        onClick={() => (needsFile ? setConfirm(true) : finish())}
        className="h-10 rounded-full bg-emerald-600 px-5 text-white shadow-md hover:bg-emerald-700 active:scale-95 dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400"
      >
        {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
        Mark my stage done
      </Button>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>You haven&apos;t shared your work yet</AlertDialogTitle>
            <AlertDialogDescription>
              The next member needs your file to start. Upload it (or add a link) first. You can still upload after
              marking done, until the review starts.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Upload first</AlertDialogCancel>
            <AlertDialogAction onClick={finish}>Mark done anyway</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Admins: change owner / work days, skip, or mark a stage done. */
export function EditStageDialog({
  paperId,
  stageId,
  stage,
  startAt = null,
  dueAt = null,
  label,
  ownerId,
  startDate,
  dueDate,
  status,
  members,
  daysOff = [],
}: {
  paperId: string;
  stageId: string;
  stage: PaperStageName;
  startAt?: string | null;
  dueAt?: string | null;
  label: string;
  ownerId: string | null;
  startDate: string | null;
  dueDate: string | null;
  status: "waiting" | "in_progress" | "done" | "skipped";
  members: { id: string; name: string }[];
  /** Days off (dates only), for the due-date warning. */
  daysOff?: DayOff[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [owner, setOwner] = useState(ownerId ?? "");
  const [start, setStart] = useState(startDate ?? "");
  const [due, setDue] = useState(dueDate ?? "");
  // Pre-exam stages pick times on the calendar; untouched legacy stages keep "whole day".
  const timed = PRE_EXAM_STAGES.includes(stage);
  const [startIso, setStartIso] = useState(startAt ?? (startDate ? toColomboISO(startDate, "08:00") : ""));
  const [dueIso, setDueIso] = useState(dueAt ?? (dueDate ? toColomboISO(dueDate, "18:00") : ""));
  const [timesTouched, setTimesTouched] = useState(false);
  const [pending, startTransition] = useTransition();

  const run = (action: "save" | "skip" | "done") =>
    startTransition(async () => {
      const result: ActionResult = await updatePaperStageAction({
        stage_id: stageId,
        paper_id: paperId,
        owner_id: owner,
        start_date: start,
        due_date: due,
        action,
        ...(timed && timesTouched && startIso && dueIso ? { stage, start_at: startIso, due_at: dueIso } : {}),
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      setOpen(false);
      router.refresh();
    });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setOwner(ownerId ?? "");
          setStart(startDate ?? "");
          setDue(dueDate ?? "");
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <PencilIcon /> Edit
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>
            {status === "skipped"
              ? "This stage is skipped. Choose an owner and save to bring it back."
              : "The owner gets this stage as a task when it starts."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            run("save");
          }}
        >
          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <Label>Owner</Label>
              <AssigneeSuggestions
                from={start ? `${start}T00:00:00+05:30` : null}
                to={due && due >= start ? `${due}T23:59:59+05:30` : null}
                stage={stage}
                onPick={setOwner}
              />
            </div>
            <Select value={owner || NONE} onValueChange={(v) => setOwner(v === NONE ? "" : v)}>
              <SelectTrigger aria-label="Owner">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No owner yet</SelectItem>
                {members.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {timed ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label>Starts</Label>
                <DateTimePicker
                  value={startIso}
                  ariaLabel={`${label} start`}
                  onChange={(iso) => {
                    setTimesTouched(true);
                    setStartIso(iso);
                    setStart(fromColomboISO(iso).date);
                  }}
                />
              </div>
              <div className="grid gap-2">
                <Label>Due</Label>
                <DateTimePicker
                  value={dueIso}
                  ariaLabel={`${label} due`}
                  minDate={start || undefined}
                  onChange={(iso) => {
                    setTimesTouched(true);
                    setDueIso(iso);
                    setDue(fromColomboISO(iso).date);
                  }}
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label htmlFor={`start-${stageId}`}>Starts</Label>
                <Input id={`start-${stageId}`} type="date" value={start} onChange={(e) => setStart(e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`due-${stageId}`}>Due</Label>
                <Input
                  id={`due-${stageId}`}
                  type="date"
                  value={due}
                  min={start || undefined}
                  onChange={(e) => setDue(e.target.value)}
                />
              </div>
            </div>
          )}
          {owner && due && awayOn(daysOff, owner, due) && (
            <DayOffWarning
              name={members.find((m) => m.id === owner)?.name ?? "The owner"}
              day={due}
              nextDay={nextWorkingDay(daysOff, owner, due)}
              onMove={() => setDue(nextWorkingDay(daysOff, owner, due))}
            />
          )}
          <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
            <div className="flex gap-2">
              {status !== "done" && status !== "skipped" && (
                <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => run("skip")}>
                  <SkipForwardIcon /> Skip
                </Button>
              )}
              {status === "in_progress" && (
                <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => run("done")}>
                  <CheckIcon /> Mark done
                </Button>
              )}
            </div>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2Icon className="animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The stage owner (or an admin) adds the link to their work, e.g. a Google Drive file. */
export function StageLinkDialog({
  paperId,
  stageId,
  label,
  link,
}: {
  paperId: string;
  stageId: string;
  label: string;
  link: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(link ?? "");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setValue(link ?? "");
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant={link ? "ghost" : "outline"}>
          <LinkIcon /> {link ? "Change link" : "Add link"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Link for {label}</DialogTitle>
          <DialogDescription>
            Paste a share link to your file (Google Drive, OneDrive…). Files aren&apos;t uploaded here, so make sure the
            team can open the link.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const result = await setStageLinkAction({ stage_id: stageId, link: value.trim(), paper_id: paperId });
              if (!result.ok) {
                toast.error(result.error);
                return;
              }
              toast.success(result.message);
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor={`link-${stageId}`}>Link</Label>
            <Input
              id={`link-${stageId}`}
              type="url"
              inputMode="url"
              placeholder="https://drive.google.com/…"
              value={value}
              maxLength={500}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
          <DialogFooter className="gap-2">
            {link && (
              <Button type="button" variant="ghost" disabled={pending} onClick={() => setValue("")}>
                Clear
              </Button>
            )}
            <Button type="submit" disabled={pending}>
              {pending && <Loader2Icon className="animate-spin" />}
              Save link
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Admins: the WhatsApp group links used for every paper (LMS admin group and physical coordinator group). */
export function GroupLinksForm({
  lmsLink,
  physicalLink,
  readOnly = false,
}: {
  lmsLink: string | null;
  physicalLink: string | null;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [lms, setLms] = useState(lmsLink ?? "");
  const [physical, setPhysical] = useState(physicalLink ?? "");
  const [pending, startTransition] = useTransition();
  const changed = lms.trim() !== (lmsLink ?? "") || physical.trim() !== (physicalLink ?? "");

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await setGroupLinksAction({
            lms_group_link: lms.trim(),
            physical_group_link: physical.trim(),
          });
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          toast.success(result.message);
          router.refresh();
        });
      }}
    >
      <div className="grid gap-2">
        <Label htmlFor="lms-link">LMS admin group</Label>
        <Input
          id="lms-link"
          type="url"
          inputMode="url"
          placeholder="https://chat.whatsapp.com/…"
          value={lms}
          readOnly={readOnly}
          maxLength={500}
          onChange={(e) => setLms(e.target.value)}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="physical-link">Physical coordinator group</Label>
        <Input
          id="physical-link"
          type="url"
          inputMode="url"
          placeholder="https://chat.whatsapp.com/…"
          value={physical}
          readOnly={readOnly}
          maxLength={500}
          onChange={(e) => setPhysical(e.target.value)}
        />
      </div>
      {!readOnly && (
        <Button type="submit" className="justify-self-start" disabled={pending || !changed}>
          {pending && <Loader2Icon className="animate-spin" />}
          Save links
        </Button>
      )}
    </form>
  );
}
