"use client";

import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { Loader2Icon, PackageIcon, PlusIcon, SearchIcon } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { moveAssetAction, saveAssetAction } from "@/lib/actions/equipment";
import type { ActionResult } from "@/lib/core/action-result";
import { formatDate } from "@/lib/core/format";
import type { AssetView } from "@/lib/equipment/custody";
import type { AssetCondition, AssetEvent, AssetState } from "@/lib/supabase/database.types";

const NETWORK: ActionResult = { ok: false, error: "Could not reach the server. Try again." };

const STATE: Record<AssetState, { label: string; variant: "secondary" | "outline" | "destructive" | "default" }> = {
  available: { label: "Available", variant: "secondary" },
  offered: { label: "Offered", variant: "outline" },
  held: { label: "Out", variant: "default" },
  repair: { label: "In repair", variant: "outline" },
  lost: { label: "Lost", variant: "destructive" },
  retired: { label: "Retired", variant: "outline" },
};
const EVENT: Record<string, string> = {
  created: "Added",
  edited: "Edited",
  offer: "Offered",
  acknowledge: "Confirmed",
  decline: "Declined",
  return: "Returned",
  damage: "Damage reported",
  loss: "Loss reported",
  repair: "Sent to repair",
  retire: "Retired",
};

type Move = { asset: AssetView; event: AssetEvent };

function useMove() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (
    asset: AssetView,
    event: AssetEvent,
    extra: { member?: string | null; condition?: AssetCondition | null; due?: string | null; note?: string } = {},
  ) => {
    setBusy(asset.id);
    const result = await moveAssetAction({
      id: asset.id,
      version: asset.version,
      event,
      member: extra.member ?? null,
      condition: extra.condition ?? null,
      due: extra.due ?? null,
      note: extra.note ?? "",
    }).catch(() => NETWORK);
    setBusy(null);
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    toast.success(result.message);
    router.refresh();
    return true;
  };
  return { busy, run };
}

/** Classes → Equipment: every tagged item, who has it and what happened to it. */
export function EquipmentRegister({
  assets,
  members,
  canEdit,
}: {
  assets: AssetView[];
  members: { id: string; name: string }[];
  canEdit: boolean;
}) {
  const [query, setQuery] = useState("");
  const q = useDeferredValue(query.trim().toLocaleLowerCase());
  const [editing, setEditing] = useState<AssetView | "new" | null>(null);
  const [moving, setMoving] = useState<Move | null>(null);
  const { busy, run } = useMove();
  const [showRetired, setShowRetired] = useState(false);

  const shown = assets.filter(
    (a) =>
      (showRetired || a.state !== "retired") &&
      (!q || [a.tag, a.name, a.holderName ?? ""].some((t) => t.toLocaleLowerCase().includes(q))),
  );
  const out = assets.filter((a) => a.state === "held" || a.state === "offered").length;
  const overdue = assets.filter((a) => a.overdue).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <SearchIcon className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            type="search"
            aria-label="Search equipment"
            placeholder="Search by tag, item or person"
            className="pl-9 text-base sm:text-sm"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {canEdit && (
          <Button type="button" onClick={() => setEditing("new")}>
            <PlusIcon /> Add item
          </Button>
        )}
      </div>
      <p className="text-muted-foreground text-xs">
        {assets.length} items · {out} out{overdue > 0 && ` · ${overdue} past their return date`}
        {assets.some((a) => a.state === "retired") && (
          <>
            {" · "}
            <button type="button" className="underline underline-offset-2" onClick={() => setShowRetired((v) => !v)}>
              {showRetired ? "Hide retired" : "Show retired"}
            </button>
          </>
        )}
      </p>

      {shown.length === 0 ? (
        <EmptyState
          icon={PackageIcon}
          title={assets.length === 0 ? "No equipment yet" : "Nothing matches"}
          description={
            assets.length === 0
              ? "Add projectors, laptops and other tagged items to track who has them."
              : "Try another tag or name."
          }
        />
      ) : (
        <ul className="divide-y rounded-xl border">
          {shown.map((a) => (
            <li key={a.id} className="space-y-2 px-4 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    <span className="text-muted-foreground mr-2 font-mono text-xs">{a.tag}</span>
                    {a.name}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {a.holderName && (a.state === "offered" ? `Offered to ${a.holderName}` : `With ${a.holderName}`)}
                    {a.holderInactive && " (account deactivated)"}
                    {a.dueOn && ` · back by ${formatDate(a.dueOn)}`}
                    {a.condition !== "good" && ` · ${a.condition}`}
                    {a.notes && ` · ${a.notes}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {a.overdue && <Badge variant="destructive">Overdue</Badge>}
                  <Badge variant={STATE[a.state].variant}>{STATE[a.state].label}</Badge>
                </div>
              </div>
              {canEdit && (
                <div className="flex flex-wrap gap-2">
                  {a.state === "available" && (
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => setMoving({ asset: a, event: "offer" })}
                    >
                      Issue
                    </Button>
                  )}
                  {(a.state === "held" || a.state === "offered") && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      onClick={() => setMoving({ asset: a, event: "return" })}
                    >
                      Take back
                    </Button>
                  )}
                  {a.state === "repair" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      disabled={busy === a.id}
                      onClick={() => void run(a, "return", { condition: "good" })}
                    >
                      Back from repair
                    </Button>
                  )}
                  {(a.state === "available" || a.state === "held") && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 text-xs"
                      disabled={busy === a.id}
                      onClick={() => void run(a, "repair")}
                    >
                      Send to repair
                    </Button>
                  )}
                  {a.state === "held" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 text-xs"
                      onClick={() => setMoving({ asset: a, event: "loss" })}
                    >
                      Mark lost
                    </Button>
                  )}
                  {(a.state === "available" || a.state === "repair" || a.state === "lost") && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 text-xs"
                      onClick={() => setMoving({ asset: a, event: "retire" })}
                    >
                      Retire
                    </Button>
                  )}
                  {a.state !== "retired" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 text-xs"
                      onClick={() => setEditing(a)}
                    >
                      Edit
                    </Button>
                  )}
                </div>
              )}
              {a.history.length > 0 && (
                <details className="text-xs">
                  <summary className="text-muted-foreground cursor-pointer">History</summary>
                  <ol className="text-muted-foreground mt-2 space-y-1">
                    {a.history.map((h, i) => (
                      <li key={i}>
                        <span className="text-foreground">{EVENT[h.event] ?? h.event}</span> {formatDate(h.at)}
                        {h.member && ` · ${h.member}`}
                        {h.condition && ` · ${h.condition}`}
                        {h.note && `: ${h.note}`}
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <AssetDialog
          key={editing === "new" ? "new" : editing.id}
          asset={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {moving && (
        <MoveDialog
          key={moving.asset.id + moving.event}
          move={moving}
          members={members}
          onClose={() => setMoving(null)}
        />
      )}
    </div>
  );
}

function AssetDialog({ asset, onClose }: { asset: AssetView | null; onClose: () => void }) {
  const router = useRouter();
  const [tag, setTag] = useState(asset?.tag ?? "");
  const [name, setName] = useState(asset?.name ?? "");
  const [notes, setNotes] = useState(asset?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    const result = await saveAssetAction({ id: asset?.id ?? null, tag, name, notes }).catch(() => NETWORK);
    setSaving(false);
    if (!result.ok) return toast.error(result.error);
    toast.success(result.message);
    onClose();
    router.refresh();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{asset ? "Edit item" : "Add item"}</DialogTitle>
          <DialogDescription>Each tag is used once, like the label stuck on the item.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
            <div className="space-y-1.5">
              <Label htmlFor="asset-tag">Tag</Label>
              <Input
                id="asset-tag"
                className="font-mono text-base sm:text-sm"
                maxLength={40}
                value={tag}
                onChange={(e) => setTag(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-name">Item</Label>
              <Input
                id="asset-name"
                className="text-base sm:text-sm"
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="asset-notes">Notes (optional)</Label>
            <Textarea
              id="asset-notes"
              rows={2}
              maxLength={500}
              className="text-base sm:text-sm"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" disabled={saving || !tag.trim() || !name.trim()} onClick={() => void save()}>
            {saving && <Loader2Icon className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MoveDialog({
  move,
  members,
  onClose,
}: {
  move: Move;
  members: { id: string; name: string }[];
  onClose: () => void;
}) {
  const { asset, event } = move;
  const { busy, run } = useMove();
  const [member, setMember] = useState("");
  const [due, setDue] = useState("");
  const [condition, setCondition] = useState<AssetCondition>(asset.condition === "damaged" ? "damaged" : "good");
  const [note, setNote] = useState("");
  const title =
    { offer: "Issue", return: "Take back", loss: "Mark lost", retire: "Retire" }[event as string] ?? "Update";

  const submit = async () => {
    const ok = await run(asset, event, {
      member: event === "offer" ? member : null,
      due: event === "offer" ? due || null : null,
      condition: event === "return" ? condition : null,
      note,
    });
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {title} {asset.tag}
          </DialogTitle>
          <DialogDescription>
            {event === "offer"
              ? "They get a notice and confirm it on their profile. It counts as theirs once they confirm."
              : event === "return"
                ? "A damaged item goes to repair and can't be issued until it is back."
                : asset.name}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {event === "offer" && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="move-member">Member</Label>
                <NativeSelect
                  id="move-member"
                  className="text-base sm:text-sm"
                  value={member}
                  onChange={(e) => setMember(e.target.value)}
                >
                  <NativeSelectOption value="">Choose a member</NativeSelectOption>
                  {members.map((m) => (
                    <NativeSelectOption key={m.id} value={m.id}>
                      {m.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="move-due">Back by (optional)</Label>
                <Input
                  id="move-due"
                  type="date"
                  className="text-base sm:text-sm"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </div>
            </>
          )}
          {event === "return" && (
            <div className="space-y-1.5">
              <Label htmlFor="move-condition">Condition</Label>
              <NativeSelect
                id="move-condition"
                className="text-base sm:text-sm"
                value={condition}
                onChange={(e) => setCondition(e.target.value as AssetCondition)}
              >
                <NativeSelectOption value="good">Good</NativeSelectOption>
                <NativeSelectOption value="fair">Fair, still usable</NativeSelectOption>
                <NativeSelectOption value="damaged">Damaged, needs repair</NativeSelectOption>
              </NativeSelect>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="move-note">Note (optional)</Label>
            <Input
              id="move-note"
              className="text-base sm:text-sm"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant={event === "loss" || event === "retire" ? "destructive" : "default"}
            disabled={busy === asset.id || (event === "offer" && !member)}
            onClick={() => void submit()}
          >
            {busy === asset.id && <Loader2Icon className="animate-spin" />} {title}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Profile → the equipment offered to or held by the member. */
export function MyEquipment({ assets }: { assets: AssetView[] }) {
  const { busy, run } = useMove();
  const [reporting, setReporting] = useState<{ asset: AssetView; event: "damage" | "loss" } | null>(null);
  const [note, setNote] = useState("");

  if (assets.length === 0)
    return <p className="text-muted-foreground text-sm">You have no equipment from the institute.</p>;
  return (
    <div className="space-y-3">
      <ul className="divide-y rounded-xl border">
        {assets.map((a) => (
          <li key={a.id} className="space-y-2 px-4 py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-sm font-medium">
                <span className="text-muted-foreground mr-2 font-mono text-xs">{a.tag}</span>
                {a.name}
              </p>
              <div className="flex items-center gap-2">
                {a.overdue && <Badge variant="destructive">Overdue</Badge>}
                <Badge variant={a.state === "offered" ? "outline" : "secondary"}>
                  {a.state === "offered" ? "Waiting for you" : "With you"}
                </Badge>
              </div>
            </div>
            {a.dueOn && <p className="text-muted-foreground text-xs">Back by {formatDate(a.dueOn)}</p>}
            {a.condition === "damaged" && <p className="text-muted-foreground text-xs">Reported damaged</p>}
            {reporting?.asset.id === a.id ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  autoFocus
                  aria-label="What happened"
                  placeholder="What happened"
                  className="text-base sm:text-sm"
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={busy === a.id || note.trim().length < 3}
                    onClick={() => void run(a, reporting.event, { note }).then((ok) => ok && setReporting(null))}
                  >
                    {reporting.event === "damage" ? "Report damage" : "Report loss"}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setReporting(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {a.state === "offered" ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 text-xs"
                      disabled={busy === a.id}
                      onClick={() => void run(a, "acknowledge")}
                    >
                      I have it
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 text-xs"
                      disabled={busy === a.id}
                      onClick={() => void run(a, "decline")}
                    >
                      Not mine
                    </Button>
                  </>
                ) : (
                  <>
                    {a.condition !== "damaged" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        onClick={() => {
                          setNote("");
                          setReporting({ asset: a, event: "damage" });
                        }}
                      >
                        Report damage
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 text-xs"
                      onClick={() => {
                        setNote("");
                        setReporting({ asset: a, event: "loss" });
                      }}
                    >
                      Report loss
                    </Button>
                  </>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-xs">
        To hand an item back, give it to the person who issued it. They mark it returned.
      </p>
    </div>
  );
}
