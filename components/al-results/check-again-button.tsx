"use client";

import { useState } from "react";
import { Loader2Icon, RotateCcwIcon } from "lucide-react";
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
  count,
  busy,
  onConfirm,
}: {
  count: number;
  busy: boolean;
  onConfirm: () => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const one = count === 1;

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
            Check {one ? "this result" : `${count.toLocaleString()} results`} again?
          </AlertDialogTitle>
          <AlertDialogDescription>
            The grades, Z-score and ranks are cleared. {one ? "The student goes" : "Each student goes"} back to the
            person {one ? "it is" : "they are"} assigned to, first in their queue, or to the open list when no one has{" "}
            {one ? "it" : "them"}. The index number, consent and notes stay. This is recorded in the activity log.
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
