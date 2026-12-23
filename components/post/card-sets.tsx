"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArchiveIcon, BookOpenIcon, DownloadIcon, FileSpreadsheetIcon, MoreHorizontalIcon, PlusIcon, UploadIcon } from "lucide-react";
import { toast } from "sonner";
import { FileUpload } from "@/components/aceternity/file-upload";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { DiffTable } from "@/components/beautiful-ui/diff-table";
import { TuteQtyList, type PickedTute, type PostTute } from "@/components/post/tute-picker";
import Stepper from "@/components/reactbits/stepper";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  applyPostListAction,
  archivePostCardAction,
  exportPostCardAction,
  savePostCardAction,
  savePostSetAction,
  stagePostListAction,
} from "@/lib/actions/post";
import { formatDateTime } from "@/lib/core/format";
import { monthLabel } from "@/lib/core/month";
import { toStageRows, type UploadDiff } from "@/lib/post/drafts";
import type { PostCardSummary, PostOverview } from "@/lib/post/queries";
import { readRoster } from "@/lib/post/read-roster";
import type { ImportPreview, RosterIssue } from "@/lib/post/roster";

const ISSUE_LABEL: Record<RosterIssue, string> = {
  "no-address": "no address",
  "vague-city": "vague city",
  "short-phone": "short number",
  "bad-phone": "unrecognised number",
  "no-reference": "no reference",
  "unknown-code": "unknown code",
  "month-differs": "another month",
  "ambiguous-month": "unclear month",
  household: "possible household",
  unprintable: "unprintable text",
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

/** Lists & tutes: one row per class card with its list and its set for the month. */
export function CardSets({
  overview,
  month,
  batchId,
  tutes,
  canEdit,
}: {
  overview: PostOverview;
  month: string;
  batchId: string;
  tutes: PostTute[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState<PostCardSummary | null>(null);
  const [editingSet, setEditingSet] = useState<PostCardSummary | null>(null);
  const [addingCard, setAddingCard] = useState(false);
  const draft = overview.draft!;
  const open = canEdit && draft.state === "open";
  const live = overview.cards.filter((c) => !c.archived);
  const archived = overview.cards.filter((c) => c.archived);

  const exportCard = (card: PostCardSummary) =>
    startTransition(async () => {
      const res = await exportPostCardAction({ draft_id: draft.id, card_id: card.id });
      if (!res.ok) return void toast.error(res.error);
      download(`${card.code || card.name} ${month} reviewed.csv`, res.data!.csv);
      toast.success(res.message);
    });

  const archive = (card: PostCardSummary, value: boolean) =>
    startTransition(async () => {
      const res = await archivePostCardAction({ id: card.id, archived: value });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      router.refresh();
    });

  return (
    <div className="space-y-3">
      <Card className="gap-3 py-4">
        <CardHeader className="flex flex-row items-start justify-between gap-3 px-4">
          <div className="space-y-1">
            <CardTitle className="text-base">Class cards · {monthLabel(month)}</CardTitle>
            <CardDescription>
              Upload each card&apos;s joined-student list from the LMS. A replacement changes only that card. Lists never
              carry over to the next month.
            </CardDescription>
          </div>
          {open && (
            <Button size="sm" variant="outline" onClick={() => setAddingCard(true)}>
              <PlusIcon /> Add card
            </Button>
          )}
        </CardHeader>
        <CardContent className="px-4">
          <ul className="divide-y rounded-lg border">
            {live.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-3 py-2.5">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
                    {c.name}
                    {c.code && <span className="text-muted-foreground text-xs font-normal">{c.code}</span>}
                    {!c.class_id && <Badge variant="secondary">Specials</Badge>}
                  </p>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {c.rows === 0 ? (
                      "No list this month"
                    ) : (
                      <>
                        {plural(c.rows, "row")}
                        {c.new_students > 0 && ` · ${c.new_students} new`}
                        {c.new_pending > 0 && ` (${c.new_pending} waiting for extras)`}
                        {c.held > 0 && ` · ${c.held} on hold`}
                        {c.file_name && (
                          <>
                            {" · "}
                            <FileSpreadsheetIcon className="inline size-3" /> {c.file_name}
                            {c.uploaded_at && ` · ${formatDateTime(c.uploaded_at)}`}
                          </>
                        )}
                      </>
                    )}
                  </p>
                  <p className="text-xs">
                    {c.base.length > 0 ? (
                      <>
                        <span className="text-muted-foreground">{c.base_explicit ? "Set for this month: " : "Class set: "}</span>
                        {c.base.map((t) => (t.qty > 1 ? `${t.name} ×${t.qty}` : t.name)).join(", ")}
                      </>
                    ) : c.class_id ? (
                      <span className="text-amber-700 dark:text-warning">No tutes scheduled for {monthLabel(month, "short")}</span>
                    ) : (
                      <span className="text-muted-foreground">Each special parcel gets its own contents</span>
                    )}
                    {c.extras.length > 0 && (
                      <span className="text-muted-foreground"> · Extras: {c.extras.map((t) => t.name).join(", ")}</span>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {open && (
                    <Button size="sm" variant="outline" onClick={() => setUploading(c)}>
                      <UploadIcon /> {c.rows ? "Replace" : "Upload"}
                    </Button>
                  )}
                  {open && (
                    <Button size="sm" variant="outline" onClick={() => setEditingSet(c)}>
                      <BookOpenIcon /> Tutes
                    </Button>
                  )}
                  {canEdit && c.rows > 0 && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Export the reviewed ${c.name} list`}
                      disabled={pending}
                      onClick={() => exportCard(c)}
                    >
                      <DownloadIcon />
                    </Button>
                  )}
                  {open && !c.is_default && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon-sm" variant="ghost" aria-label={`More for ${c.name}`}>
                          <MoreHorizontalIcon />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => archive(c, true)}>
                          <ArchiveIcon /> Archive card
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {archived.length > 0 && (
            <p className="text-muted-foreground mt-2 text-xs">
              Archived:{" "}
              {archived.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && ", "}
                  {c.name}
                  {open && (
                    <Button variant="link" size="sm" className="h-auto px-1 text-xs" onClick={() => archive(c, false)}>
                      Restore
                    </Button>
                  )}
                </span>
              ))}
            </p>
          )}
        </CardContent>
      </Card>

      {uploading && (
        <UploadCardDialog
          card={uploading}
          draftId={draft.id}
          month={month}
          codes={overview.cards.flatMap((c) => (c.code ? [c.code] : []))}
          onClose={() => setUploading(null)}
        />
      )}
      {editingSet && (
        <SetEditor
          card={editingSet}
          draftId={draft.id}
          month={month}
          tutes={tutes}
          free={overview.uses_stock ? new Map(overview.stock.map((t) => [t.tute_id, t.free])) : undefined}
          onClose={() => setEditingSet(null)}
        />
      )}
      {addingCard && <AddCardDialog overview={overview} batchId={batchId} onClose={() => setAddingCard(false)} />}
    </div>
  );
}

/** Read the file, show what it would change, then replace this card's list. */
function UploadCardDialog({
  card,
  draftId,
  month,
  codes,
  onClose,
}: {
  card: PostCardSummary;
  draftId: string;
  month: string;
  codes: string[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [file, setFile] = useState<{ name: string; size: number } | null>(null);
  const [read, setRead] = useState<ImportPreview | null>(null);
  const [staged, setStaged] = useState<{ uploadId: string; diff: UploadDiff } | null>(null);
  const [reading, setReading] = useState(false);
  const [pending, startTransition] = useTransition();

  const choose = async (f: File) => {
    setFile({ name: f.name, size: f.size });
    setStaged(null);
    setRead(null);
    setReading(true);
    try {
      setRead(await readRoster(f, { cardCodes: codes, postingMonth: month }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That file could not be read.");
    } finally {
      setReading(false);
    }
  };

  const check = () =>
    startTransition(async () => {
      if (!read) return;
      const res = await stagePostListAction({ draft_id: draftId, card_id: card.id, file_name: read.fileName, rows: toStageRows(read.rows) });
      if (!res.ok) return void toast.error(res.error);
      setStaged(res.data!);
    });

  const apply = async (): Promise<boolean> => {
    if (!staged) return false;
    const res = await applyPostListAction({ draft_id: draftId, upload_id: staged.uploadId, revision: staged.diff.revision });
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    toast.success(res.message);
    router.refresh();
    onClose();
    return true;
  };

  const issues = Object.entries(read?.issues ?? {}) as [RosterIssue, number][];
  const d = staged?.diff;
  const uploadSteps = [
    { key: "choose", label: "Choose file", state: read ? ("done" as const) : ("active" as const) },
    { key: "review", label: "Review diff", state: staged ? ("done" as const) : read ? ("active" as const) : ("waiting" as const) },
    { key: "apply", label: card.rows ? "Replace list" : "Save list", state: staged ? ("active" as const) : ("waiting" as const) },
  ];
  const diffRows = (d?.conflicts ?? []).slice(0, 12).map((c) => ({
    key: c.id,
    label: c.name,
    changes: [
      [
        "Edited row",
        "Manual review",
        c.kind === "removed" ? "Not in new file (will review)" : "Changed in new file",
      ] as [string, string, string],
    ],
  }));

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {card.rows ? "Replace" : "Upload"} the {card.name} list
          </DialogTitle>
          <DialogDescription>
            {monthLabel(month)} · the LMS export with name, Address, Nearest city, Mobile 1, Mobile 2 and Description.
          </DialogDescription>
        </DialogHeader>

        <Stepper steps={uploadSteps} compact />

        {!staged ? (
          <div className="space-y-3">
            <FileUpload accept=".csv,.xlsx" onFile={choose} file={file} disabled={reading || pending} hint="CSV or Excel, up to 10 MB" />
            {reading && <p className="text-muted-foreground text-sm">Reading the file…</p>}
            {read && (
              <div className="space-y-1 text-sm">
                <p>
                  {plural(read.rows.length, "row")} in <span className="font-medium">{read.fileName}</span>
                </p>
                {issues.length > 0 && (
                  <p className="text-muted-foreground">
                    To review after saving: {issues.map(([k, n]) => `${n} ${ISSUE_LABEL[k]}`).join(", ")}
                  </p>
                )}
                {read.warnings.map((w) => (
                  <p key={w} className="text-amber-700 dark:text-warning">
                    {w}
                  </p>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 tabular-nums sm:grid-cols-4">
              <div>
                <dt className="text-muted-foreground text-xs">Added</dt>
                <dd>{d!.added.length}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">Changed</dt>
                <dd>{d!.changed.length}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">Removed</dt>
                <dd>{d!.removed.length}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">Unchanged</dt>
                <dd>{d!.unchanged}</dd>
              </div>
            </dl>
            {diffRows.length > 0 && (
              <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border px-3 py-1">
                <p className="pt-1 font-medium">Edited by hand, and the file changes them</p>
                <DiffTable rows={diffRows} />
              </div>
            )}
            {d!.removed.length > 0 && (
              <p className="text-muted-foreground">
                Removed: {d!.removed.slice(0, 8).map((r) => r.name).join(", ")}
                {d!.removed.length > 8 && ` and ${d!.removed.length - 8} more`}
              </p>
            )}
            {d!.added.length + d!.changed.length + d!.removed.length === 0 && (
              <p className="text-muted-foreground">Same as the saved list. Nothing will change.</p>
            )}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          {!staged ? (
            <Button onClick={check} disabled={!read || pending}>
              Check changes
            </Button>
          ) : (
            <StatefulButton onClick={apply} doneLabel="Saved" disabled={pending}>
              {card.rows ? "Replace list" : "Save list"}
            </StatefulButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The card's standard set for this month and its new-student extras. Changes affect this draft only. */
function SetEditor({
  card,
  draftId,
  month,
  tutes,
  free,
  onClose,
}: {
  card: PostCardSummary;
  draftId: string;
  month: string;
  tutes: PostTute[];
  free?: Map<string, number>;
  onClose: () => void;
}) {
  const router = useRouter();
  const [base, setBase] = useState<PickedTute[]>(card.base.map((t) => ({ tute_id: t.tute_id, qty: t.qty })));
  const [extras, setExtras] = useState<PickedTute[]>(card.extras.map((t) => ({ tute_id: t.tute_id, qty: t.qty })));
  const [pending, startTransition] = useTransition();
  const same = (a: PickedTute[], b: { tute_id: string; qty: number }[]) =>
    a.length === b.length && a.every((x) => b.some((y) => y.tute_id === x.tute_id && y.qty === x.qty));

  const save = (useClassSet = false) =>
    startTransition(async () => {
      if (useClassSet || !same(base, card.base)) {
        const res = await savePostSetAction({ draft_id: draftId, card_id: card.id, kind: "base", month, items: useClassSet ? [] : base });
        if (!res.ok) return void toast.error(res.error);
      }
      if (!same(extras, card.extras)) {
        const res = await savePostSetAction({ draft_id: draftId, card_id: card.id, kind: "extra", month: null, items: extras });
        if (!res.ok) return void toast.error(res.error);
      }
      toast.success("Tutes saved");
      router.refresh();
      onClose();
    });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Tutes for {card.name}</DialogTitle>
          <DialogDescription>
            {card.base_explicit
              ? `This card has its own set for ${monthLabel(month)}.`
              : `Starts from the class's ${monthLabel(month)} schedule. Changing it here keeps a set for this card and month only.`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {card.class_id && (
            <section className="space-y-2">
              <Label>Standard set · each parcel</Label>
              <TuteQtyList
                items={base}
                tutes={tutes}
                free={free}
                onChange={setBase}
                disabled={pending}
                empty="No tutes yet. Every learner on this card would get an empty parcel."
              />
            </section>
          )}
          <section className="space-y-2">
            <Label>New-student extras</Label>
            <p className="text-muted-foreground text-xs">
              Suggested for students marked new. You choose Apply or No extras for them in Review.
            </p>
            <TuteQtyList items={extras} tutes={tutes} free={free} onChange={setExtras} disabled={pending} empty="No extras." />
          </section>
        </div>
        <DialogFooter className="gap-2">
          {card.base_explicit && (
            <Button type="button" variant="ghost" className="sm:mr-auto" onClick={() => save(true)} disabled={pending}>
              Use the class schedule
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button onClick={() => save()} disabled={pending}>
            Save tutes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A new card: a second list for a class (say Full Payment), or a Specials card with no class. */
function AddCardDialog({ overview, batchId, onClose }: { overview: PostOverview; batchId: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const classes = [
    ...new Map(overview.cards.filter((c) => c.class_id).map((c) => [c.class_id!, c.class_name ?? c.name])).entries(),
  ];

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await savePostCardAction({
        batch_id: batchId,
        class_id: String(f.get("class_id") || "") || null,
        name: String(f.get("name") ?? ""),
        code: String(f.get("code") ?? ""),
        ref_pattern: String(f.get("ref_pattern") ?? ""),
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      router.refresh();
      onClose();
    });
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add a class card</DialogTitle>
          <DialogDescription>Each card has its own monthly list. Several cards can share one class.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="card-name">Name</Label>
            <Input id="card-name" name="name" required maxLength={120} placeholder="Grand Revision Full Payment" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="card-class">Class</Label>
            <NativeSelect id="card-class" name="class_id" defaultValue="">
              <NativeSelectOption value="">None (Specials)</NativeSelectOption>
              {classes.map(([id, name]) => (
                <NativeSelectOption key={id} value={id}>
                  {name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="card-code">Short code</Label>
              <Input id="card-code" name="code" maxLength={20} placeholder="27GRF.P" autoCapitalize="characters" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="card-ref">Reference pattern</Label>
              <Input id="card-ref" name="ref_pattern" maxLength={60} placeholder="Optional" />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Close
            </Button>
            <Button type="submit" disabled={pending}>
              Add card
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
