"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { SOFT, undoToast } from "@/components/paper/kit";
import type { Fit, StudioLabel } from "@/components/post/label-sheet";
import { Sticker } from "@/components/post/label-stage";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { approvePostTightFitAction, correctPostLabelAction, savePostDraftRowAction } from "@/lib/actions/post";
import type { PostDraftLabel } from "@/lib/post/queries";
import { sameDestination, shorterName, type SheetLayout } from "@/lib/post/sheets";
import "@/components/post/sheet/sheet.css";

export type LabelValues = { name: string; address: string; city: string; phone1: string; phone2: string; ref: string };
const valuesOf = (l: StudioLabel): LabelValues => ({
  name: l.name,
  address: l.address,
  city: l.city,
  phone1: l.phone1 ?? "",
  phone2: l.phone2 ?? "",
  ref: l.ref,
});

const fitText = (fit: Fit, approved: boolean) =>
  ({
    ok: `Fits at ${fit.pt} pt.`,
    small: `Fits, with smaller text at ${fit.pt} pt.`,
    tight: approved ? "Fits when squeezed. Someone checked it and said yes." : "Fits only when squeezed. Check that it reads well.",
    overflow: "Too long for the space. Shorten it, or put fewer labels on a sheet.",
  })[fit.state];

/** For labels that live in the page and not in a round: where a change goes, and what else can be done with a label. */
export type OwnLabels = {
  /** True when the form can close. */
  save: (label: StudioLabel, values: LabelValues) => boolean;
  approve: (key: string) => void;
  /** The design or paper changed. */
  layout: (next: SheetLayout) => void;
  more: (label: StudioLabel) => ReactNode;
};

type Props = {
  label: StudioLabel & Partial<Pick<PostDraftLabel, "row_id" | "learners">>;
  /** set: a label of the Label studio, which keeps its own copy (see `own`). */
  stage: "draft" | "round" | "set";
  layout: SheetLayout;
  fit: Fit | undefined;
  approved: boolean;
  fitKeyFor: (l: StudioLabel) => Promise<string>;
  /** The round's class year. Not needed with `own`. */
  batchId?: string;
  own?: OwnLabels;
  canEdit: boolean;
  /** The round's other live labels, to warn when a correction now points at one of them. */
  others?: StudioLabel[];
  onClose: () => void;
  onSaved: () => void;
  onDirty?: (dirty: boolean) => void;
};

/**
 * One label picked up from the sheet, with its words beside it. Before release the change goes to the draft row
 * (this parcel only). After release it corrects the frozen label, which then has to be printed and stuck on again;
 * the address book changes only when that box is ticked.
 */
export function LabelForm({ label, stage, layout, fit, approved, fitKeyFor, batchId, own, canEdit, others = [], onClose, onSaved, onDirty }: Props) {
  const start = valuesOf(label);
  const [v, setV] = useState<LabelValues>(start);
  const [book, setBook] = useState(false);
  const [pending, startTransition] = useTransition();
  const set = (k: keyof LabelValues, value: string) => setV((p) => ({ ...p, [k]: value }));
  const shared = (label.learners ?? 1) > 1;
  const suggestion = shorterName(v.name);
  const dirty = (Object.keys(v) as (keyof LabelValues)[]).some((k) => v[k] !== start[k]);

  const save = async (values: LabelValues, rev: number) => {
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

  const submit = () => {
    if (own) {
      if (own.save(label, v)) onClose();
      return;
    }
    startTransition(async () => {
      const res = await save(v, label.label_rev);
      if (!res.ok) {
        toast.error(res.error);
        // Someone else may have corrected this label: read it again.
        if (stage === "round") onSaved();
        return;
      }
      const nextRev = stage === "round" && res.data && "rev" in res.data ? res.data.rev : label.label_rev;
      undoToast(res.message || "Label saved", () =>
        void save(start, nextRev).then((r) => {
          if (r.ok) onSaved();
          else toast.error(r.error);
        }),
      );
      onSaved();
      onClose();
    });
  };

  const approve = () =>
    startTransition(async () => {
      const key = await fitKeyFor(label);
      if (own) return own.approve(key);
      const res = await approvePostTightFitAction({ batch_id: batchId!, key, code: label.code });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      onSaved();
    });

  const moved = v.address !== start.address || v.phone1 !== start.phone1 || v.phone2 !== start.phone2;
  const matches = stage === "round" && moved ? sameDestination(label.id, v, others) : [];

  const preview: StudioLabel = { ...label, ...v, phone1: v.phone1 || null, phone2: v.phone2 || null };

  useEffect(() => {
    onDirty?.(dirty);
    return () => onDirty?.(false);
  }, [dirty, onDirty]);

  const tight = fit?.state === "tight";
  const oneName = !(stage === "draft" && shared);
  const line = (k: Exclude<keyof LabelValues, "address">, text: string, extra: { max: number; tel?: boolean; off?: boolean }) => (
    <label>
      <span>{text}</span>
      <input
        value={v[k]}
        maxLength={extra.max}
        inputMode={extra.tel ? "tel" : undefined}
        placeholder={extra.tel ? "07XXXXXXXX" : undefined}
        autoComplete="off"
        disabled={!canEdit || extra.off}
        onChange={(e) => set(k, e.target.value)}
      />
    </label>
  );

  return (
    <form
      className="ls-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty && !pending && v.name.trim() && v.address.trim()) submit();
      }}
    >
      <motion.div className="ls-held" initial={{ x: -70, rotate: -7, opacity: 0 }} animate={{ x: 0, rotate: 0, opacity: 1 }} transition={SOFT}>
        <Sticker label={preview} layout={layout} pt={fit?.pt} tight={tight} width={310} height={220} />
      </motion.div>
      {fit && <p className={fit.state === "overflow" ? "ps-bad" : "ps-q"}>{fitText(fit, approved)}</p>}

      <div className="ls-words">
        {line("name", "Name", { max: 300, off: !oneName })}
        <label>
          <span>Address</span>
          <textarea rows={3} maxLength={500} value={v.address} disabled={!canEdit} onChange={(e) => set("address", e.target.value)} />
        </label>
        {line("city", "City", { max: 100 })}
        {line("phone1", "Mobile 1", { max: 20, tel: true })}
        {line("phone2", "Mobile 2", { max: 20, tel: true })}
        {line("ref", "Reference", { max: 300, off: stage === "draft" })}
      </div>

      {!oneName && <p className="ps-q">This parcel joins {label.learners} learners. Change each name in Review.</p>}
      {canEdit && oneName && suggestion && (
        <button type="button" className="ps-link" onClick={() => set("name", suggestion)}>
          Use the shorter name {suggestion}
        </button>
      )}
      {stage === "round" && canEdit && dirty && (
        <label className="ls-book">
          <Checkbox checked={book} onCheckedChange={(c) => setBook(c === true)} />
          Change it in the address book too, for future lists
        </label>
      )}
      {matches.length > 0 && (
        <p role="status" className="ls-note">
          Now the same address or mobile as {matches.slice(0, 3).map((m) => `${m.code} (${m.name})`).join(", ")}
          {matches.length > 3 ? ` and ${matches.length - 3} more` : ""}. Each parcel keeps its own label. If they should go together, take one
          of them out on the posting sheet.
        </p>
      )}

      {canEdit && (dirty || (tight && !approved)) && (
        <div className="ls-act">
          {dirty ? (
            <>
              <button type="submit" className="ps-pill" disabled={pending || !v.name.trim() || !v.address.trim()}>
                Save label
              </button>
              <button type="button" className="ps-link" onClick={onClose}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" className="ps-pill" onClick={approve} disabled={pending}>
              It reads well, print it
            </button>
          )}
        </div>
      )}
    </form>
  );
}

/** The same form in a side panel, for pages without a label sheet beside it. */
export function LabelEditor(props: Props) {
  return (
    <Sheet open onOpenChange={(o) => !o && props.onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Label {props.label.code}</SheetTitle>
          <SheetDescription>
            {props.stage === "draft" ? "Changes apply to this parcel only." : "The parcel keeps its place and its tracking number."}
          </SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">
          <LabelForm {...props} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
