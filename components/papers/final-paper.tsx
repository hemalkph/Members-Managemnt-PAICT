"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CheckIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { stamp } from "@/components/fx/stamp";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { finalizeLibraryPaperAction } from "@/lib/actions/papers";
import { setTaskStatusAction } from "@/lib/actions/tasks";
import { cn } from "@/lib/utils";

export type FinalCandidate = { id: string; fileName: string; stageLabel: string; isMain: boolean; when: string };

const MEDIUM = { si: "Sinhala", en: "English" } as const;

/**
 * The reviewer picks the medium's final paper. With `taskId` it also marks the
 * review done ("finish"); without, it only changes the pick.
 */
export function FinalPaperPicker({
  paperId,
  medium,
  candidates,
  current,
  taskId = null,
  stageLabel,
  logPages = false,
}: {
  paperId: string;
  medium: "si" | "en";
  candidates: FinalCandidate[];
  current: string | null;
  taskId?: string | null;
  stageLabel: string;
  logPages?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const fallback = current ?? candidates.find((c) => c.isMain)?.id ?? candidates[0]?.id ?? "";
  const [picked, setPicked] = useState(fallback);
  const finishing = Boolean(taskId);
  const name = MEDIUM[medium];

  const save = () =>
    startTransition(async () => {
      const chosen = await finalizeLibraryPaperAction({ paper_id: paperId, medium, file_id: picked });
      if (!chosen.ok) {
        toast.error(chosen.error);
        return;
      }
      if (taskId) {
        const done = await setTaskStatusAction({ id: taskId, status: "done" });
        if (!done.ok) {
          toast.error(done.error);
          router.refresh();
          return;
        }
        stamp("Done", `Final ${name} paper picked`);
        toast.success(
          logPages ? `${stageLabel} done. Add your page count in My work` : `${stageLabel} done. The final ${name} paper is in the library`,
          logPages ? { action: { label: "Add pages", onClick: () => router.push("/work") }, duration: 10_000 } : undefined,
        );
      } else {
        toast.success(chosen.message);
      }
      setOpen(false);
      router.refresh();
    });

  return (
    <>
      {finishing ? (
        <Button
          onClick={() => setOpen(true)}
          className="h-10 rounded-full bg-emerald-600 px-5 text-white shadow-md hover:bg-emerald-700 active:scale-95 dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400"
        >
          <CheckIcon /> Choose final paper and finish
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          Change final paper
        </Button>
      )}
      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (v) setPicked(fallback);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Which is the final {name} paper?</DialogTitle>
            <DialogDescription>
              It goes into the Paper library {finishing ? "when you finish" : "straight away"}, and the type setter hands it
              over.
            </DialogDescription>
          </DialogHeader>
          {candidates.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              There is no {name} file yet. Upload the corrected paper in your stage first.
            </p>
          ) : (
            <fieldset className="grid gap-2">
              <legend className="sr-only">Final {name} paper</legend>
              {candidates.map((c) => (
                <label
                  key={c.id}
                  className={cn(
                    "hover:bg-muted/60 flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-[background-color,border-color,box-shadow]",
                    picked === c.id && "border-primary bg-primary/5 shadow-[0_0_0_3px_rgb(8_104_216/0.15)]",
                  )}
                >
                  <input
                    type="radio"
                    name={`final-${medium}`}
                    value={c.id}
                    checked={picked === c.id}
                    onChange={() => setPicked(c.id)}
                    className="accent-primary mt-0.5 size-4"
                  />
                  <span className="min-w-0 space-y-0.5">
                    <span className="block truncate text-sm font-medium">{c.fileName}</span>
                    <span className="text-muted-foreground block text-xs">
                      {c.stageLabel} · {c.when}
                      {c.isMain ? " · marked correct" : ""}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button disabled={pending || !picked} onClick={save}>
              {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
              {finishing ? "Save and finish" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
