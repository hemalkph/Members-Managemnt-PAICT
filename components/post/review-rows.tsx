"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { CheckIcon, PackageIcon, PauseIcon, PencilIcon, PlusIcon, RotateCcwIcon, SearchIcon, UsersIcon } from "lucide-react";
import { toast } from "sonner";
import { SelectionDock } from "@/components/21st/selection-dock";
import { ApprovalCard } from "@/components/beautiful-ui/approval-card";
import { EmptyState } from "@/components/empty-state";
import { OneOffDialog } from "@/components/post/one-off-dialog";
import { SpecialEditor } from "@/components/post/special-editor";
import type { PostTute } from "@/components/post/tute-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  confirmCleanPostAction,
  decidePostExtrasAction,
  loadPostRowsAction,
  postHouseholdAction,
  removePostClassRowsAction,
  samePostLearnerAction,
  savePostDraftRowAction,
} from "@/lib/actions/post";
import { monthLabel } from "@/lib/core/month";
import type { PostCardSummary, PostDraftRow, PostOverview, PostRowFilter, PostRowPage } from "@/lib/post/queries";

const FILTERS: { value: PostRowFilter; label: string; count?: keyof NonNullable<PostOverview["counts"]> }[] = [
  { value: "all", label: "All", count: "rows" },
  { value: "issues", label: "To check", count: "issues" },
  { value: "matches", label: "In two classes", count: "two_classes" },
  { value: "homes", label: "Same address", count: "homes" },
  { value: "new", label: "New students", count: "new" },
  { value: "specials", label: "Specials", count: "specials" },
  { value: "holds", label: "On hold", count: "holds" },
  { value: "removed", label: "Removed", count: "removed" },
];

const ISSUE_TEXT: Record<string, string> = {
  "no-address": "No address",
  "vague-city": "Vague city",
  "short-phone": "Short number",
  "bad-phone": "Unrecognised number",
  "unknown-code": "Unknown code",
  "month-differs": "Another month",
  "ambiguous-month": "Unclear month",
  household: "Possible household",
  unprintable: "Unprintable text",
};

/** Review rows 50 at a time. The Specials tab uses the same list with its own filter and the contents editor. */
export function ReviewRows({
  overview,
  first,
  firstFilter,
  filter: initialFilter,
  month,
  tutes,
  canEdit,
  specials = false,
  onFilterChange,
}: {
  overview: PostOverview;
  /** The first page as the server sent it, and the filter it was read with. */
  first: PostRowPage | null;
  firstFilter: PostRowFilter;
  filter: PostRowFilter;
  month: string;
  tutes: PostTute[];
  canEdit: boolean;
  specials?: boolean;
  onFilterChange?: (filter: PostRowFilter) => void;
}) {
  const router = useRouter();
  const draft = overview.draft!;
  const open = canEdit && draft.state === "open";
  const cards = new Map(overview.cards.map((c) => [c.id, c]));
  const [filter, setFilter] = useState<PostRowFilter>(specials ? "specials" : initialFilter);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState<PostRowPage | null>(!specials && firstFilter === filter ? first : null);
  const [loading, startLoading] = useTransition();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<PostDraftRow | null>(null);
  const [contents, setContents] = useState<PostDraftRow | null>(null);
  const [deciding, setDeciding] = useState<{ row: PostDraftRow; kind: "matches" | "homes" } | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const query = useRef({ filter, search });
  // The server already sent the first page; the effect below skips its first run when it did.
  const fresh = useRef(page !== null);
  const seen = useRef(first);

  const load = (after: string | null = null) =>
    startLoading(async () => {
      const q = query.current;
      const res = await loadPostRowsAction({ draft_id: draft.id, filter: q.filter, search: q.search || null, after });
      if (!res.ok) return void toast.error(res.error);
      // A slow answer for an older filter or search is dropped.
      if (q !== query.current) return;
      setPage((prev) => (after && prev ? { rows: [...prev.rows, ...res.data!.rows], next: res.data!.next } : res.data!));
    });

  // New filter or search: the first page again. The revision reloads it after any saved change.
  useEffect(() => {
    if (fresh.current) {
      fresh.current = false;
      return;
    }
    // After a save the refreshed page brings the new first rows with it, so there is nothing to fetch.
    const sent = first !== seen.current && !specials && !search && firstFilter === filter ? first : null;
    seen.current = first;
    if (sent) {
      query.current = { filter, search };
      setPage(sent);
      return;
    }
    const t = setTimeout(() => {
      query.current = { filter, search };
      load();
    }, search ? 250 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, search, draft.revision]);

  const changed = () => router.refresh();
  const [addingOneOff, setAddingOneOff] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // "/" jumps to the search box, unless someone is already typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pickFilter = (value: string) => {
    if (!value) return;
    setFilter(value as PostRowFilter);
    setChosen([]);
    onFilterChange?.(value as PostRowFilter);
  };

  const confirmClean = () =>
    startTransition(async () => {
      const res = await confirmCleanPostAction({ draft_id: draft.id });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      changed();
    });

  const decideExtras = (apply: boolean) =>
    startTransition(async () => {
      const res = await decidePostExtrasAction({ draft_id: draft.id, row_ids: chosen, yes: apply });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      setChosen([]);
      changed();
    });

  const restore = (r: PostDraftRow) =>
    startTransition(async () => {
      const res = await removePostClassRowsAction({ draft_id: draft.id, row_ids: [r.id], yes: false });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      changed();
    });

  const rows = page?.rows ?? [];
  const selectable = open && filter === "new";
  const counts = overview.counts;

  return (
    <div className="space-y-3">
      {!specials && (
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={filter}
          onValueChange={pickFilter}
          className="flex w-full flex-wrap justify-start"
          aria-label="Show rows"
        >
          {FILTERS.map((f) => (
            <ToggleGroupItem key={f.value} value={f.value} className="flex-none px-3">
              {f.label}
              {f.count && counts && <span className="text-muted-foreground ml-1 tabular-nums">{counts[f.count]}</span>}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            ref={searchRef}
            placeholder="Name, mobile, address or reference"
            aria-label="Search rows"
            aria-keyshortcuts="/"
            className="pl-9"
          />
        </div>
        {open && specials && (
          <Button variant="outline" onClick={() => setAddingOneOff(true)}>
            <PlusIcon /> Add one-off parcel
          </Button>
        )}
        {open && counts && counts.clean > 0 && !specials && (
          <Button variant="outline" onClick={confirmClean} disabled={pending}>
            <CheckIcon /> Confirm {counts.clean} clean address{counts.clean === 1 ? "" : "es"}
          </Button>
        )}
        {selectable && rows.length > 0 && (
          <Button variant="ghost" onClick={() => setChosen(rows.filter((r) => r.new_student).map((r) => r.id))}>
            Choose all shown
          </Button>
        )}
      </div>

      {page && rows.length === 0 ? (
        <EmptyState
          icon={specials ? PackageIcon : UsersIcon}
          title={search ? "No rows match" : specials ? "No special parcels" : "Nothing here"}
          description={
            specials
              ? "Double sets, other months, specials cards, edited parcels and one-off parcels show here."
              : "Try another filter, or upload a list on Lists & tutes."
          }
        />
      ) : (
        <Card className="gap-0 py-0">
          <ul className="divide-y" aria-busy={loading}>
            {rows.map((r) => {
              const card = cards.get(r.card_id);
              const differs = r.content_month && r.content_month !== month;
              return (
                <li key={r.id} className="flex items-start gap-3 px-3 py-2.5">
                  {selectable && (
                    <Checkbox
                      className="mt-1"
                      checked={chosen.includes(r.id)}
                      disabled={!r.new_student}
                      aria-label={`Choose ${r.display_name}`}
                      onCheckedChange={(v) => setChosen(v ? [...chosen, r.id] : chosen.filter((x) => x !== r.id))}
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                      <span className="font-medium">{r.display_name}</span>
                      <span className="text-muted-foreground text-xs">
                        {card?.code || card?.name} · {r.source.description || "no reference"} · row {r.source_row}
                      </span>
                    </p>
                    <p className="text-sm whitespace-pre-line">
                      {r.address || <span className="text-muted-foreground">No address</span>}
                      {r.city && <span className="text-muted-foreground"> · {r.city}</span>}
                    </p>
                    {(r.phone1 || r.phone2) && (
                      <p className="text-muted-foreground text-xs tabular-nums">{[r.phone1, r.phone2].filter(Boolean).join(" / ")}</p>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {r.removed ? (
                        <Badge variant="secondary">Removed from this class</Badge>
                      ) : r.hold_reason ? (
                        <Badge variant="secondary">On hold · {r.hold_reason}</Badge>
                      ) : r.address_ok ? (
                        <Badge variant="success">Address confirmed</Badge>
                      ) : (
                        <Badge variant={r.needs_fix ? "destructive" : "outline"}>{r.needs_fix ? "Needs fixing" : "Not confirmed"}</Badge>
                      )}
                      {r.twins.length > 0 && (
                        <Badge variant={r.matches.length > 0 ? "warning" : "outline"}>
                          Also in {r.twins.map((t) => cards.get(t.card_id)?.name ?? "another class").join(", ")}
                          {r.matches.length === 0 && " · one parcel"}
                        </Badge>
                      )}
                      {r.new_student && (
                        <Badge variant={r.extras_decision ? "outline" : "warning"}>
                          New{r.extras_decision === "apply" ? " · extras" : r.extras_decision === "none" ? " · no extras" : " · choose extras"}
                        </Badge>
                      )}
                      {r.sets > 1 && <Badge variant="outline">{r.sets} sets</Badge>}
                      {differs && <Badge variant="outline">{monthLabel(r.content_month!, "short")}</Badge>}
                      {r.source.one_off && <Badge variant="outline">One-off</Badge>}
                      {r.choices.length > 0 && !r.source.one_off && <Badge variant="outline">Special · own contents</Badge>}
                      {r.household && <Badge variant="outline">Shared parcel</Badge>}
                      {r.issues
                        .filter((i) => ISSUE_TEXT[i] && !(r.address_ok && ["vague-city", "short-phone", "bad-phone", "unprintable"].includes(i)))
                        .map((i) => (
                          <Badge key={i} variant="outline" className="text-muted-foreground">
                            {ISSUE_TEXT[i]}
                          </Badge>
                        ))}
                    </div>
                    {open && (r.twins.length > 0 || r.homes.length > 0) && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {r.twins.length > 0 && (
                          <Button size="sm" variant="outline" onClick={() => setDeciding({ row: r, kind: "matches" })}>
                            {r.matches.length > 0 ? "In two classes. Choose what to do" : "Change the two-class choice"}
                          </Button>
                        )}
                        {r.homes.length > 0 && (
                          <Button size="sm" variant="outline" onClick={() => setDeciding({ row: r, kind: "homes" })}>
                            Share one parcel?
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                  {open && r.removed && (
                    <Button size="sm" variant="outline" className="shrink-0" onClick={() => restore(r)} disabled={pending}>
                      <RotateCcwIcon /> Bring back
                    </Button>
                  )}
                  {open && !r.removed && (
                    <div className="flex shrink-0 flex-col gap-1.5 sm:flex-row">
                      <Button size="sm" variant="outline" onClick={() => setContents(r)}>
                        <PackageIcon /> Contents
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setEditing(r)}>
                        <PencilIcon /> Edit
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {(page?.next || !page) && (
            <div className="border-t p-2 text-center">
              <Button variant="ghost" size="sm" disabled={loading || !page} onClick={() => load(page!.next)}>
                {loading || !page ? "Loading…" : "Show 50 more"}
              </Button>
            </div>
          )}
        </Card>
      )}

      {selectable && (
        <SelectionDock count={chosen.length} onClear={() => setChosen([])}>
          <Button size="sm" className="rounded-full" disabled={pending} onClick={() => decideExtras(true)}>
            Apply extras to {chosen.length}
          </Button>
          <Button size="sm" variant="outline" className="rounded-full" disabled={pending} onClick={() => decideExtras(false)}>
            No extras needed
          </Button>
        </SelectionDock>
      )}

      {editing && <RowEditor row={editing} month={month} onClose={() => setEditing(null)} onSaved={changed} />}
      {contents && (
        <SpecialEditor
          row={contents}
          card={cards.get(contents.card_id)}
          month={month}
          tutes={tutes}
          onClose={() => setContents(null)}
          onSaved={changed}
          canRemove={open}
        />
      )}
      {addingOneOff && (
        <OneOffDialog draftId={draft.id} cards={overview.cards} tutes={tutes} onClose={() => setAddingOneOff(false)} onSaved={changed} />
      )}
      {deciding && (
        <DecideDialog
          draftId={draft.id}
          row={deciding.row}
          kind={deciding.kind}
          cards={cards}
          onClose={() => setDeciding(null)}
          onSaved={changed}
        />
      )}
    </div>
  );
}

/** Fix one row. The file's own values stay beside the fields; typing survives a failed save. */
function RowEditor({ row, month, onClose, onSaved }: { row: PostDraftRow; month: string; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState({
    display_name: row.display_name,
    address: row.address,
    city: row.city,
    phone1: row.phone1 ?? "",
    phone2: row.phone2 ?? "",
    content_month: row.content_month ?? "",
    sets: row.sets,
    new_student: row.new_student,
    hold_reason: row.hold_reason ?? "",
  });
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof typeof v>(k: K, value: (typeof v)[K]) => setV((p) => ({ ...p, [k]: value }));

  const save = (confirm: boolean) =>
    startTransition(async () => {
      const res = await savePostDraftRowAction({
        id: row.id,
        values: {
          display_name: v.display_name,
          address: v.address,
          city: v.city,
          phone1: v.phone1.trim() || null,
          phone2: v.phone2.trim() || null,
          content_month: v.content_month || null,
          sets: v.sets,
          new_student: v.new_student,
          hold_reason: v.hold_reason.trim(),
          ...(confirm ? { address_ok: true } : {}),
        },
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(confirm ? "Saved and confirmed" : "Saved");
      onSaved();
      onClose();
    });

  const field = (id: keyof typeof v, label: string, from?: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`row-${id}`}>{label}</Label>
      <Input id={`row-${id}`} value={String(v[id])} onChange={(e) => set(id, e.target.value as never)} {...props} />
      {from !== undefined && from !== String(v[id]) && <p className="text-muted-foreground text-xs">In the file: {from || "blank"}</p>}
    </div>
  );

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{row.source.name}</SheetTitle>
          <SheetDescription>
            Row {row.source_row} · {row.source.description || "no reference"}
          </SheetDescription>
        </SheetHeader>
        <div className="space-y-4 px-4">
          {field("display_name", "Name on the label", row.source.name, { maxLength: 150 })}
          <div className="space-y-1.5">
            <Label htmlFor="row-address">Address</Label>
            <Textarea id="row-address" rows={4} maxLength={500} value={v.address} onChange={(e) => set("address", e.target.value)} />
            {row.source.address !== v.address && <p className="text-muted-foreground text-xs whitespace-pre-line">In the file: {row.source.address || "blank"}</p>}
          </div>
          {field("city", "Nearest city", row.source.city, { maxLength: 100 })}
          <div className="grid gap-4 sm:grid-cols-2">
            {field("phone1", "Mobile 1", row.source.mobile1, { inputMode: "tel", placeholder: "07XXXXXXXX" })}
            {field("phone2", "Mobile 2", row.source.mobile2, { inputMode: "tel", placeholder: "07XXXXXXXX" })}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="row-month">Tutes for</Label>
              <Input id="row-month" type="month" value={v.content_month} onChange={(e) => set("content_month", e.target.value)} />
              {!v.content_month && <p className="text-muted-foreground text-xs">Blank means {monthLabel(month)}.</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="row-sets">Sets per parcel</Label>
              <Input
                id="row-sets"
                type="number"
                inputMode="numeric"
                min={1}
                max={10}
                value={v.sets}
                onChange={(e) => set("sets", Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="row-new">New student</Label>
            <Switch id="row-new" checked={v.new_student} onCheckedChange={(c) => set("new_student", c)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="row-hold">
              <PauseIcon className="size-3.5" /> Hold reason
            </Label>
            <Input id="row-hold" maxLength={200} value={v.hold_reason} placeholder="Leave blank to post" onChange={(e) => set("hold_reason", e.target.value)} />
            <p className="text-muted-foreground text-xs">A held row stays in the list for a later top-up.</p>
          </div>
        </div>
        <SheetFooter className="flex-row flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button variant="outline" onClick={() => save(false)} disabled={pending}>
            Save
          </Button>
          <Button onClick={() => save(true)} disabled={pending || !v.address.trim()}>
            Save and confirm address
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

/** The two review questions, asked one at a time with every row side by side. */
function DecideDialog({
  draftId,
  row,
  kind,
  cards,
  onClose,
  onSaved,
}: {
  draftId: string;
  row: PostDraftRow;
  kind: "matches" | "homes";
  cards: Map<string, PostCardSummary>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [others, setOthers] = useState<PostDraftRow[] | null>(null);
  // "yes", "no", or the ID of the one row to keep. The two-class question starts with nothing chosen.
  const [choice, setChoice] = useState<string | null>(kind === "homes" ? "yes" : null);
  const [pending, startTransition] = useTransition();
  const ids = kind === "matches" ? row.twins.map((t) => t.id) : row.homes;

  useEffect(() => {
    void loadPostRowsAction({ draft_id: draftId, ids }).then((res) => {
      if (res.ok) setOthers(res.data!.rows);
      else toast.error(res.error);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.id]);

  const answer = () =>
    startTransition(async () => {
      const all = [row.id, ...ids];
      const input = { draft_id: draftId, row_ids: all, yes: choice === "yes" };
      const res =
        kind === "homes"
          ? await postHouseholdAction(input)
          : choice === "yes" || choice === "no"
            ? await samePostLearnerAction(input)
            : await removePostClassRowsAction({ draft_id: draftId, row_ids: all.filter((id) => id !== choice), yes: true });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      onSaved();
      onClose();
    });

  const all = [row, ...(others ?? [])];
  const className = (r: PostDraftRow) => cards.get(r.card_id)?.name ?? "this class";
  // The same Student ID in every file is one student, whatever the answer.
  const oneId = Boolean(row.source.stable_key) && all.every((r) => r.source.stable_key?.toLowerCase() === row.source.stable_key?.toLowerCase());
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{kind === "matches" ? "This student is in two classes" : "Should they share one parcel?"}</DialogTitle>
          <DialogDescription>
            {kind === "matches"
              ? "Remove one if it was our mistake, or keep both if they bought two cards."
              : "Same address. Confirm whether these learners should travel together in one parcel."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {all.map((r) => (
            <div key={r.id} className="space-y-1 rounded-lg border p-3 text-sm">
              <p className="font-medium">{r.source.name}</p>
              <p className="text-muted-foreground text-xs">
                {className(r)} · {r.source.description || "no reference"}
                {r.source.stable_key && ` · ID ${r.source.stable_key}`}
              </p>
              <p className="whitespace-pre-line">{r.address}</p>
              <p className="text-muted-foreground text-xs tabular-nums">{[r.phone1, r.phone2].filter(Boolean).join(" / ")}</p>
            </div>
          ))}
          {others === null && <p className="text-muted-foreground text-sm">Loading the other rows…</p>}
        </div>
        <ApprovalCard<string>
          question="Choose how to handle these rows"
          value={choice}
          onChange={setChoice}
          options={
            kind === "matches"
              ? [
                  ...all.map((r) => ({
                    value: r.id,
                    label: `Keep only ${className(r)}`,
                    body: (
                      <p className="text-muted-foreground text-xs">
                        Our mistake. Take them off {all.filter((o) => o.id !== r.id).map(className).join(" and ")}. You can bring them back from Removed.
                      </p>
                    ),
                  })),
                  {
                    value: "yes",
                    label: "Bought both (1 parcel)",
                    body: <p className="text-muted-foreground text-xs">Keep both classes in one parcel with one label. A tute in both sets goes once.</p>,
                  },
                  ...(oneId
                    ? []
                    : [
                        {
                          value: "no",
                          label: "Different students",
                          body: <p className="text-muted-foreground text-xs">They only share a mobile number. Each gets their own parcel.</p>,
                        },
                      ]),
                ]
              : [
                  {
                    value: "yes",
                    label: "Share one parcel (1 label)",
                    body: <p className="text-muted-foreground text-xs">Keep every learner&apos;s books together inside one envelope and print one combined label.</p>,
                  },
                  {
                    value: "no",
                    label: "Separate parcels",
                    body: <p className="text-muted-foreground text-xs">Pack and label each learner separately.</p>,
                  },
                ]
          }
          footer={
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
              <Button onClick={answer} disabled={pending || others === null || choice === null}>
                Confirm decision
              </Button>
            </DialogFooter>
          }
        />
      </DialogContent>
    </Dialog>
  );
}
