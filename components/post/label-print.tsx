"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { ArrowLeftIcon, PrinterIcon } from "lucide-react";
import { toast } from "sonner";
import { withCodes } from "@/components/post/label-sheet";
import { LabelStudio } from "@/components/post/label-studio";
import { ReceiverOrSender } from "@/components/post/sender-sheet";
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { confirmPostLabelsAppliedAction, confirmPostLabelsPrintedAction, createPostLabelJobAction } from "@/lib/actions/post";
import { monthLabel } from "@/lib/core/month";
import type { PostLabelJob, PostLabelLayout, PostRoundLabels } from "@/lib/post/queries";
import { DEFAULT_LAYOUT, DEFAULT_PRINT, parseCodes } from "@/lib/post/sheets";

type Scope = "all" | "tray" | "specials" | "selected";

function Back({ roundId }: { roundId: string }) {
  return (
    <Button asChild variant="ghost">
      <Link href={`/admin/post/${roundId}`}>
        <ArrowLeftIcon /> Back to the round
      </Link>
    </Button>
  );
}

/** Choose what to print from a released round, check it in the studio, then freeze it as a print job. */
export function LabelPrintSetup({
  data,
  layouts,
  fits,
  canPrint,
  canEdit,
  canViewList = true,
  initialTray,
}: {
  data: PostRoundLabels;
  layouts: PostLabelLayout[];
  fits: string[];
  /** True for coordinators and assigned label operators. */
  canPrint: boolean;
  /** True for coordinators (may edit label text, save layouts, approve tight fits). */
  canEdit: boolean;
  canViewList?: boolean;
  initialTray?: number;
}) {
  const router = useRouter();
  const { round } = data;
  const all = useMemo(() => withCodes(data.parcels), [data.parcels]);
  const trays = useMemo(() => {
    const m = new Map<number, { letter: string; total: number; packed: number; special: boolean }>();
    for (const p of all) {
      const t = m.get(p.tray) ?? { letter: p.letter, total: 0, packed: 0, special: p.special };
      t.total++;
      if (p.status === "packed") t.packed++;
      m.set(p.tray, t);
    }
    return m;
  }, [all]);
  const readyTray = (tray: number) => {
    const t = trays.get(tray);
    return Boolean(t && t.packed === t.total);
  };

  const hasInitialTray = initialTray !== undefined && trays.has(initialTray);
  const [scope, setScope] = useState<Scope>(hasInitialTray ? "tray" : "all");
  const [tray, setTray] = useState<number>(hasInitialTray ? initialTray : ([...trays.keys()][0] ?? 1));
  const [codes, setCodes] = useState("");
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const request = useRef<{ key: string; id: string } | null>(null);

  const chosen = useMemo(() => parseCodes(codes, all), [codes, all]);
  const inScope = useMemo(() => {
    const packed = all.filter((p) => p.status === "packed");
    if (scope === "all") return packed.filter((p) => readyTray(p.tray));
    if (scope === "specials") return packed.filter((p) => p.special && readyTray(p.tray));
    if (scope === "tray") return readyTray(tray) ? packed.filter((p) => p.tray === tray) : [];
    const ids = new Set(chosen.ids);
    return packed.filter((p) => ids.has(p.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, scope, tray, chosen]);
  const reprints = inScope.filter((p) => p.printed_rev === p.label_rev).length;
  const toPrint = all.filter((p) => p.printed_rev !== p.label_rev).length;
  const toApply = all.filter((p) => p.applied_rev !== p.label_rev).length;
  const packing = round.status === "packing";

  const prepare = (sheets: number, layout: typeof DEFAULT_LAYOUT, options: typeof DEFAULT_PRINT) =>
    startTransition(async () => {
      // One request ID per identical choice, so a double press or a retry makes one job.
      const key = JSON.stringify([scope, tray, chosen.ids, layout, options, reason.trim()]);
      if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
      const res = await createPostLabelJobAction({
        round_id: round.id,
        scope,
        tray: scope === "tray" ? tray : null,
        ids: scope === "selected" ? chosen.ids : null,
        mode: options.mode,
        layout,
        first_slot: options.firstSlot,
        dividers: options.dividers,
        reverse: options.reverse,
        sheets,
        reason: reason.trim() || null,
        request_id: request.current.id,
      });
      if (!res.ok) return void toast.error(res.error);
      router.push(`/admin/post/${round.id}/print?job=${res.data!.id}`);
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Back roundId={round.id} />
        {canViewList && (
          <Button asChild variant="outline">
            <Link href={`/admin/post/${round.id}/print?view=list`}>Post list</Link>
          </Button>
        )}
      </div>
      <div className="space-y-1">
        <h1 className="text-xl font-medium tracking-tight sm:text-2xl">
          Labels · {monthLabel(round.month)} {round.kind === "main" ? "main round" : "top-up round"}
        </h1>
        <p className="text-muted-foreground text-sm tabular-nums">
          {all.length} parcels · {toPrint} label{toPrint === 1 ? "" : "s"} to print · {toApply} to apply
        </p>
      </div>

      <ReceiverOrSender parcels={all.length} canEdit={canEdit}>
        {!packing ? (
          <Alert>
            <AlertTitle>This round is no longer packing</AlertTitle>
            <AlertDescription>Labels can be printed while a round is packing. The post list is still available.</AlertDescription>
          </Alert>
        ) : (
          <Card className="gap-3 py-4">
            <CardContent className="space-y-3 px-4">
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={scope}
                onValueChange={(v) => v && setScope(v as Scope)}
                className="flex w-full flex-wrap justify-start"
                aria-label="What to print"
              >
                <ToggleGroupItem value="all" className="flex-none px-3">
                  All ready trays
                </ToggleGroupItem>
                <ToggleGroupItem value="tray" className="flex-none px-3">
                  One tray
                </ToggleGroupItem>
                <ToggleGroupItem value="specials" className="flex-none px-3">
                  Specials
                </ToggleGroupItem>
                <ToggleGroupItem value="selected" className="flex-none px-3">
                  Chosen labels
                </ToggleGroupItem>
              </ToggleGroup>
              {scope === "tray" && (
                <NativeSelect value={String(tray)} onChange={(e) => setTray(Number(e.target.value))} aria-label="Tray">
                  {[...trays.entries()].map(([n, t]) => (
                    <NativeSelectOption key={n} value={String(n)}>
                      Tray {t.letter} · {t.total} {t.special ? "special" : "parcels"} · {t.packed === t.total ? "packed" : `${t.total - t.packed} to pack`}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              )}
              {scope === "selected" && (
                <div className="space-y-1.5">
                  <Label htmlFor="codes">Label codes or ranges</Label>
                  <Input id="codes" value={codes} placeholder="A-012 to A-020, C-003" onChange={(e) => setCodes(e.target.value)} />
                  {chosen.unknown.length > 0 && <p className="text-destructive text-sm">Not found: {chosen.unknown.join(", ")}</p>}
                </div>
              )}
              {reprints > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="reason">Reprint reason</Label>
                  <Input
                    id="reason"
                    value={reason}
                    maxLength={200}
                    placeholder="Printer jam, damaged label…"
                    onChange={(e) => setReason(e.target.value)}
                  />
                  <p className="text-muted-foreground text-xs">
                    {reprints} of these were printed before. A reprint keeps the parcel and its tracking number.
                  </p>
                </div>
              )}
              {inScope.length === 0 && (
                <p className="text-muted-foreground text-sm">
                  {scope === "tray" ? "This tray is not fully packed yet." : "Nothing here is ready. Labels print once their tray is packed."}
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {packing && inScope.length > 0 && (
          <LabelStudio
            key={`${scope}-${tray}-${chosen.ids.join(",")}`}
            stage="round"
            labels={inScope}
            batchId={round.batch_id}
            layouts={layouts}
            fits={fits}
            canEdit={canEdit}
            initialLayout={layouts[0]?.layout ?? DEFAULT_LAYOUT}
            initialOptions={DEFAULT_PRINT}
            onChanged={() => router.refresh()}
            actions={(ctx) => (
              <Button
                size="sm"
                disabled={!canPrint || !ctx.ready || pending || (reprints > 0 && !reason.trim())}
                onClick={() => prepare(ctx.pages.length, ctx.layout, ctx.options)}
              >
                <PrinterIcon /> Prepare {ctx.labels} label{ctx.labels === 1 ? "" : "s"}
              </Button>
            )}
          />
        )}
      </ReceiverOrSender>
    </div>
  );
}

/** A frozen print job: exactly these labels in this order. Printing, then confirming, are separate steps. */
export function LabelPrintJob({
  job,
  batchId,
  fits,
  canPrint,
  canEdit,
}: {
  job: PostLabelJob;
  batchId: string;
  fits: string[];
  canPrint: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();
  const labels = useMemo(() => withCodes(job.parcels), [job.parcels]);
  const j = job.job;
  const n = labels.length;

  const printed = () =>
    startTransition(async () => {
      const res = await confirmPostLabelsPrintedAction({ job_id: j.id });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      setAsking(false);
      router.refresh();
    });
  const applied = () =>
    startTransition(async () => {
      const res = await confirmPostLabelsAppliedAction({ job_id: j.id });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      router.refresh();
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Back roundId={j.round_id} />
        <Button asChild variant="outline">
          <Link href={`/admin/post/${j.round_id}/print`}>Choose other labels</Link>
        </Button>
      </div>
      <div className="space-y-1">
        <h1 className="text-xl font-medium tracking-tight sm:text-2xl">
          {j.reprint ? "Reprint" : "Print"} {n} label{n === 1 ? "" : "s"} · {j.sheets} sheet{j.sheets === 1 ? "" : "s"}
        </h1>
        <p className="text-muted-foreground text-sm">
          {j.printed_at ? "Printed. Apply the labels in print order, then mark them applied." : "Print, then confirm the sheets came out right."}
          {j.reason && ` Reason: ${j.reason}`}
        </p>
      </div>

      {job.stale && (
        <Alert variant="destructive">
          <AlertTitle>
            {job.stale_count} label{job.stale_count === 1 ? "" : "s"} changed since this preview
          </AlertTitle>
          <AlertDescription>
            A label was corrected, a parcel was voided or unpacked, or the round moved on. Make a fresh preview and print that.
            <Button asChild size="sm" variant="outline" className="mt-2">
              <Link href={`/admin/post/${j.round_id}/print`}>Make a fresh preview</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <LabelStudio
        stage="round"
        labels={labels}
        batchId={batchId}
        layouts={[]}
        fits={fits}
        canEdit={false}
        locked
        initialLayout={j.layout}
        initialOptions={{ mode: j.mode, firstSlot: j.first_slot, dividers: j.dividers, reverse: j.reverse }}
        onChanged={() => router.refresh()}
        onPrinted={() => canPrint && !job.stale && setAsking(true)}
        actions={(ctx) => (
          <>
            <Button size="sm" disabled={!ctx.ready || job.stale} onClick={ctx.print}>
              <PrinterIcon /> {j.printed_at ? "Print again" : `Print ${ctx.pages.length} sheet${ctx.pages.length === 1 ? "" : "s"}`}
            </Button>
            {canPrint && !job.stale && !j.printed_at && (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => setAsking(true)}>
                Sheets printed
              </Button>
            )}
            {canPrint && !job.stale && j.printed_at && (
              <Button size="sm" variant="outline" disabled={pending} onClick={applied}>
                Mark {n} applied
              </Button>
            )}
            {!canEdit && <span className="text-muted-foreground text-xs">Layout fixed by coordinator</span>}
          </>
        )}
      />

      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Did every sheet print correctly?</AlertDialogTitle>
            <AlertDialogDescription>
              Check the count ({j.sheets} sheet{j.sheets === 1 ? "" : "s"}), the scale and that no text is cut off. Closing the print window
              does not count as printed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not yet</AlertDialogCancel>
            <AlertDialogAction onClick={printed} disabled={pending}>
              Yes, mark printed
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
