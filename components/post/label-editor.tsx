"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { LabelFace, type Fit, type StudioLabel } from "@/components/post/label-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { approvePostTightFitAction, correctPostLabelAction, savePostDraftRowAction } from "@/lib/actions/post";
import type { PostDraftLabel } from "@/lib/post/queries";
import { geometry, sameDestination, shorterName, type SheetLayout } from "@/lib/post/sheets";

type Values = { name: string; address: string; city: string; phone1: string; phone2: string; ref: string };
const valuesOf = (l: StudioLabel): Values => ({
  name: l.name,
  address: l.address,
  city: l.city,
  phone1: l.phone1 ?? "",
  phone2: l.phone2 ?? "",
  ref: l.ref,
});

const FIT_TEXT: Record<Fit["state"], string> = {
  ok: "Fits",
  small: "Fits at a smaller size",
  tight: "Fits only as a tight fit",
  overflow: "Too long for this cell",
};

/**
 * Edit one label in a side panel. Before release the change goes to the draft row (this parcel only).
 * After release it corrects the frozen label, which then has to be printed and applied again; the
 * address book changes only when that box is ticked.
 */
export function LabelEditor({
  label,
  stage,
  layout,
  fit,
  approved,
  fitKeyFor,
  batchId,
  canEdit,
  others = [],
  onClose,
  onSaved,
}: {
  label: StudioLabel & Partial<Pick<PostDraftLabel, "row_id" | "learners">>;
  stage: "draft" | "round";
  layout: SheetLayout;
  fit: Fit | undefined;
  approved: boolean;
  fitKeyFor: (l: StudioLabel) => Promise<string>;
  batchId: string;
  canEdit: boolean;
  /** The round's other live labels, to warn when a correction now points at one of them. */
  others?: StudioLabel[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const start = valuesOf(label);
  const [v, setV] = useState<Values>(start);
  const [book, setBook] = useState(false);
  const [pending, startTransition] = useTransition();
  const set = (k: keyof Values, value: string) => setV((p) => ({ ...p, [k]: value }));
  const shared = (label.learners ?? 1) > 1;
  const suggestion = shorterName(v.name);
  const dirty = (Object.keys(v) as (keyof Values)[]).some((k) => v[k] !== start[k]);

  const save = async (values: Values, rev: number) => {
    if (stage === "draft") {
      return savePostDraftRowAction({
        id: label.row_id!,
        values: {
          ...(shared ? {} : { display_name: values.name }),
          address: values.address,
          city: values.city,
          phone1: values.phone1.trim() || null,
          phone2: values.phone2.trim() || null,
        },
      });
    }
    return correctPostLabelAction({
      parcel_id: label.id,
      rev,
      values: { ...values, phone1: values.phone1.trim(), phone2: values.phone2.trim() },
      address_book: book,
    });
  };

  const submit = () =>
    startTransition(async () => {
      const res = await save(v, label.label_rev);
      if (!res.ok) {
        toast.error(res.error);
        // Someone else may have corrected this label: read it again.
        if (stage === "round") onSaved();
        return;
      }
      const nextRev = stage === "round" && res.data && "rev" in res.data ? res.data.rev : label.label_rev;
      toast.success(res.message || "Label saved", {
        action: {
          label: "Undo",
          onClick: () =>
            void save(start, nextRev).then((r) => {
              if (r.ok) onSaved();
              else toast.error(r.error);
            }),
        },
      });
      onSaved();
      onClose();
    });

  const approve = () =>
    startTransition(async () => {
      const res = await approvePostTightFitAction({ batch_id: batchId, key: await fitKeyFor(label), code: label.code });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      onSaved();
    });

  const moved = v.address !== start.address || v.phone1 !== start.phone1 || v.phone2 !== start.phone2;
  const matches = stage === "round" && moved ? sameDestination(label.id, v, others) : [];

  const preview: StudioLabel = { ...label, ...v, phone1: v.phone1 || null, phone2: v.phone2 || null };

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Label {label.code}</SheetTitle>
          <SheetDescription>
            {stage === "draft" ? "Changes apply to this parcel only." : "A correction keeps the parcel and its tracking number."}
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-4 px-4">
          <div className="flex flex-wrap items-center gap-2">
            {fit && (
              <Badge variant={fit.state === "overflow" || (fit.state === "tight" && !approved) ? "destructive" : "outline"}>
                {FIT_TEXT[fit.state]}
                {fit.state !== "overflow" && ` · ${fit.pt} pt`}
              </Badge>
            )}
            {approved && fit?.state === "tight" && <Badge variant="success">Tight fit approved</Badge>}
          </div>
          <div className="overflow-hidden rounded-md border bg-white text-black">
            <div className="mx-auto" style={{ width: `${geometry(layout).cellW}mm`, height: `${geometry(layout).cellH}mm`, maxWidth: "100%" }}>
              <LabelFace label={preview} layout={layout} pt={fit?.pt} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="label-name">Name</Label>
            <Input
              id="label-name"
              value={v.name}
              maxLength={300}
              disabled={!canEdit || (stage === "draft" && shared)}
              onChange={(e) => set("name", e.target.value)}
            />
            {stage === "draft" && shared && (
              <p className="text-muted-foreground text-xs">This parcel joins {label.learners} learners. Change each name in Review.</p>
            )}
            {canEdit && suggestion && !(stage === "draft" && shared) && (
              <Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={() => set("name", suggestion)}>
                Use the shorter name {suggestion}
              </Button>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="label-address">Address</Label>
            <Textarea
              id="label-address"
              rows={4}
              maxLength={500}
              value={v.address}
              disabled={!canEdit}
              onChange={(e) => set("address", e.target.value)}
            />
            <p className="text-muted-foreground text-xs">Press Enter to start a new line on the label.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="label-city">City</Label>
            <Input id="label-city" value={v.city} maxLength={100} disabled={!canEdit} onChange={(e) => set("city", e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="label-phone1">Mobile 1</Label>
              <Input
                id="label-phone1"
                inputMode="tel"
                placeholder="07XXXXXXXX"
                value={v.phone1}
                disabled={!canEdit}
                onChange={(e) => set("phone1", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="label-phone2">Mobile 2</Label>
              <Input
                id="label-phone2"
                inputMode="tel"
                placeholder="07XXXXXXXX"
                value={v.phone2}
                disabled={!canEdit}
                onChange={(e) => set("phone2", e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="label-ref">Reference</Label>
            <Input
              id="label-ref"
              value={v.ref}
              maxLength={300}
              disabled={!canEdit || stage === "draft"}
              onChange={(e) => set("ref", e.target.value)}
            />
            {stage === "draft" && <p className="text-muted-foreground text-xs">From the list file&apos;s Description.</p>}
          </div>
          {stage === "round" && canEdit && (
            <label className="flex items-start gap-2 text-sm">
              <Checkbox className="mt-0.5" checked={book} onCheckedChange={(c) => setBook(c === true)} />
              <span>
                Also update the address book
                <span className="text-muted-foreground block text-xs">Future lists start from this address.</span>
              </span>
            </label>
          )}
          {matches.length > 0 && (
            <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/8 px-3 py-2 text-sm">
              Now the same address or mobile as {matches.slice(0, 3).map((m) => `${m.code} (${m.name})`).join(", ")}
              {matches.length > 3 ? ` and ${matches.length - 3} more` : ""}. Each parcel keeps its own label. If they should go
              together, void one of them on the round.
            </p>
          )}
        </div>

        <SheetFooter className="flex-row flex-wrap justify-end gap-2">
          {canEdit && fit?.state === "tight" && !approved && !dirty && (
            <Button variant="outline" className="sm:mr-auto" onClick={approve} disabled={pending}>
              Approve tight fit
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          {canEdit && (
            <Button onClick={submit} disabled={pending || !dirty || !v.name.trim() || !v.address.trim()}>
              {stage === "draft" ? "Save label" : "Save correction"}
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
