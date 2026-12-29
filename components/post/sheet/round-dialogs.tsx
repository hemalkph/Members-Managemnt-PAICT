"use client";

import Link from "next/link";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { PostDuty, PostRoundStaff } from "@/lib/post/queries";

/** Who packs and who labels this round. */
export function RoundStaff({
  staff,
  open,
  busy,
  onOpenChange,
  onAssign,
}: {
  staff: PostRoundStaff;
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onAssign: (staffId: string, duty: PostDuty, on: boolean) => void;
}) {
  const assigned = new Set(staff.assigned.map((a) => `${a.id}:${a.duty}`));
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Who works on this round</SheetTitle>
          <SheetDescription>
            Packing staff see classes, tutes and rack places only, never a name or address. Label staff see this round&apos;s
            addresses, print its labels and add the numbers.
          </SheetDescription>
        </SheetHeader>
        <div className="mt-4 space-y-3 px-4 pb-6">
          {staff.eligible.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Nobody has the Speed Post packing or labels job yet. Give them access on{" "}
              <Link href="/admin/members" className="text-primary underline">
                Members
              </Link>{" "}
              first.
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {staff.eligible.map((m) => (
                <li key={m.id} className="space-y-2 px-3 py-2.5 text-sm">
                  <p className="font-medium">{m.name}</p>
                  <div className="flex flex-wrap gap-4">
                    {(["pack", "label"] as const)
                      .filter((d) => m.duties.includes(d))
                      .map((d) => (
                        <label key={d} className="flex cursor-pointer items-center gap-2 text-xs">
                          <Checkbox disabled={busy} checked={assigned.has(`${m.id}:${d}`)} onCheckedChange={(v) => onAssign(m.id, d, v === true)} />
                          {d === "pack" ? "Packing" : "Labels and numbers"}
                        </label>
                      ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export type Confirm = "cancel" | { takeOut: string; name: string } | { returned: string };

/** Only for the three things Undo can't take back. */
export function ConfirmRound({
  what,
  round,
  usesStock,
  busy,
  onClose,
  onCancelRound,
  onTakeOut,
  onReturned,
}: {
  what: Confirm | null;
  round: number;
  usesStock: boolean;
  busy: boolean;
  onClose: () => void;
  onCancelRound: () => void;
  onTakeOut: (id: string) => void;
  onReturned: (id: string, usable: boolean) => void;
}) {
  const cancel = what === "cancel";
  const out = what && what !== "cancel" && "takeOut" in what ? what : null;
  const back = what && what !== "cancel" && "returned" in what ? what : null;
  return (
    <AlertDialog open={what !== null} onOpenChange={(v) => !v && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{cancel ? `Cancel round ${round}?` : out ? `Take ${out.name} out?` : "The parcel came back"}</AlertDialogTitle>
          <AlertDialogDescription>
            {cancel
              ? `${usesStock ? "Its held copies become free again and its" : "Its"} students can go in another round.`
              : out
                ? `They won't get a parcel in this round.${usesStock ? " Their held copies become free again." : ""}`
                : usesStock
                  ? "Are the tutes still good? Good copies go back on the shelf. The address needs checking before the next parcel."
                  : "This round isn't linked to Tute stock, so the shelf count stays the same. The address needs checking before the next parcel."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Close</AlertDialogCancel>
          {back && usesStock && (
            <Button variant="outline" disabled={busy} onClick={() => onReturned(back.returned, false)}>
              Damaged
            </Button>
          )}
          <AlertDialogAction
            disabled={busy}
            onClick={() => {
              if (cancel) onCancelRound();
              if (out) onTakeOut(out.takeOut);
              if (back) onReturned(back.returned, usesStock);
            }}
          >
            {cancel ? `Cancel round ${round}` : out ? "Take out" : usesStock ? "Good, back on the shelf" : "Mark as back"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
