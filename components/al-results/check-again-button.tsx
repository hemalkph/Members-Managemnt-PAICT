"use client";

import { useState } from "react";
import { Loader2Icon, RotateCcwIcon } from "lucide-react";
import { alNameList } from "@/lib/al-results/check-again";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

/** Sends saved results back to be collected again, after a confirm, since the result is cleared. */
export function CheckAgainButton({
  names,
  hiddenTicked = 0,
  busy,
  onConfirm,
}: {
  /** The students that will be sent back. */
  names: string[];
  /** Ticked students outside the current list, which are left alone. */
  hiddenTicked?: number;
  busy: boolean;
  onConfirm: () => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const one = names.length === 1;

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" className="h-9" disabled={busy}>
          <RotateCcwIcon />
          Check again
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Check {one ? "this result" : `${names.length.toLocaleString()} results`} again?
          </AlertDialogTitle>
          <p className="text-sm font-medium break-words">{alNameList(names)}</p>
          {hiddenTicked > 0 && (
            <p className="text-sm">
              {hiddenTicked.toLocaleString()} ticked {hiddenTicked === 1 ? "student isn't" : "students aren't"} in the
              current list and won&apos;t be changed
            </p>
          )}
          <AlertDialogDescription>
            The grades, Z-score and ranks are cleared. {one ? "The student goes" : "Each student goes"} back to the
            person {one ? "it is" : "they are"} assigned to, first in their queue, or to the open list when no one has{" "}
            {one ? "it" : "them"}. The index number, consent and notes stay. You can bring{" "}
            {one ? "the old result" : "old results"} back until a new one is saved.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              if (await onConfirm()) setOpen(false);
            }}
          >
            {busy ? <Loader2Icon className="animate-spin" /> : <RotateCcwIcon />}
            Check again
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
