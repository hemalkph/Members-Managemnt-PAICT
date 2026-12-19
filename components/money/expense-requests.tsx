"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangleIcon, FileTextIcon, Loader2Icon, PlusIcon, ReceiptIcon } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { safeFileName } from "@/components/papers/paper-files";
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
import {
  addExpenseReceiptAction,
  decideExpenseAction,
  openReceiptAction,
  submitExpenseAction,
  withdrawExpenseAction,
} from "@/lib/actions/expenses";
import type { ActionResult } from "@/lib/core/action-result";
import { formatDate, formatLKR } from "@/lib/core/format";
import { createClient } from "@/lib/supabase/client";
import type { ExpenseView } from "@/lib/money/expenses";
import type { ExpenseCategory, ExpenseState } from "@/lib/supabase/database.types";

export const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  stationery: "Stationery",
  equipment: "Equipment",
  transport: "Transport",
  venue: "Venue or hall",
  online: "Online tools",
  refreshments: "Refreshments",
  repairs: "Repairs",
  other: "Other",
};

const STATE: Record<ExpenseState, { label: string; variant: "secondary" | "outline" | "destructive" | "default" }> = {
  pending: { label: "Waiting for a decision", variant: "secondary" },
  authorised: { label: "Authorised", variant: "default" },
  accepted: { label: "Accepted", variant: "default" },
  declined: { label: "Declined", variant: "destructive" },
  reimbursed: { label: "Reimbursed", variant: "outline" },
  withdrawn: { label: "Withdrawn", variant: "outline" },
};

const HISTORY: Record<string, string> = {
  submitted: "Sent",
  edited: "Changed",
  receipt: "Receipt added",
  withdrawn: "Withdrawn",
  authorise: "Authorised",
  accept_receipt: "Receipt accepted",
  decline: "Declined",
  reimburse: "Reimbursed",
};

const NETWORK: ActionResult = { ok: false, error: "Could not reach the server. Try again." };
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Colombo" });

/** Upload a receipt into the member's own private folder. */
async function uploadReceipt(me: string, file: File): Promise<{ path: string; name: string } | { error: string }> {
  if (file.size > 10 * 1024 * 1024) return { error: "The receipt is over 10 MB. Take a smaller photo." };
  const path = `${me}/${Date.now()}-${safeFileName(file.name || "receipt.jpg")}`;
  const { error } = await createClient()
    .storage.from("expense-receipts")
    .upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) return { error: "Could not upload the receipt. Try again." };
  return { path, name: (file.name || "receipt").slice(0, 200) };
}
const removeUpload = (path: string) =>
  createClient()
    .storage.from("expense-receipts")
    .remove([path])
    .catch(() => null);

async function openReceipt(id: string) {
  const tab = window.open("", "_blank");
  const result = await openReceiptAction({ id }).catch(() => NETWORK as ActionResult<{ url: string }>);
  if (result.ok && result.data) {
    if (tab) tab.location.href = result.data.url;
    else window.location.assign(result.data.url);
    return;
  }
  tab?.close();
  toast.error(result.ok ? "This receipt can't be opened right now." : result.error);
}

function ReceiptButton({ e }: { e: ExpenseView }) {
  if (!e.hasReceipt) return null;
  return (
    <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => void openReceipt(e.id)}>
      <FileTextIcon className="size-3.5" /> Receipt
    </Button>
  );
}

function Amounts({ e }: { e: ExpenseView }) {
  return (
    <span className="tabular-nums">
      {formatLKR(e.actualAmount ?? e.amount)}
      {e.actualAmount !== null && e.actualAmount !== e.amount && (
        <span className="text-muted-foreground"> · asked {formatLKR(e.amount)}</span>
      )}
      {e.authorisedAmount !== null && e.state === "authorised" && (
        <span className="text-muted-foreground"> · up to {formatLKR(e.authorisedAmount)}</span>
      )}
    </span>
  );
}

function History({ e }: { e: ExpenseView }) {
  if (e.history.length === 0) return null;
  return (
    <details className="text-xs">
      <summary className="text-muted-foreground cursor-pointer">History</summary>
      <ol className="mt-2 space-y-1">
        {e.history.map((h, i) => (
          <li key={i} className="text-muted-foreground">
            <span className="text-foreground">{HISTORY[h.decision] ?? h.decision}</span> {formatDate(h.at)}
            {h.by && ` by ${h.by}`}
            {h.note && `: ${h.note}`}
          </li>
        ))}
      </ol>
    </details>
  );
}

/** My work → Requests: send a purchase request or an expense already paid, and follow it. */
export function MyRequests({
  requests,
  classes,
  me,
}: {
  requests: ExpenseView[];
  classes: { id: string; name: string }[];
  me: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<ExpenseView | "new" | null>(null);
  const [receiptFor, setReceiptFor] = useState<ExpenseView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const withdraw = async (e: ExpenseView) => {
    setBusy(e.id);
    const result = await withdrawExpenseAction({ id: e.id, version: e.version }).catch(() => NETWORK);
    setBusy(null);
    if (!result.ok) return toast.error(result.error);
    toast.success(result.message);
    router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          Ask before you buy, or send a receipt for something you already paid. A main admin decides.
        </p>
        <Button type="button" onClick={() => setEditing("new")}>
          <PlusIcon /> New request
        </Button>
      </div>

      {requests.length === 0 ? (
        <EmptyState
          icon={ReceiptIcon}
          title="No requests yet"
          description="Purchases you ask for and expenses you paid for the classes show here."
        />
      ) : (
        <ul className="divide-y rounded-xl border">
          {requests.map((e) => (
            <li key={e.id} className="space-y-2 px-4 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-medium">{e.title}</p>
                  <p className="text-muted-foreground text-xs">
                    {e.kind === "purchase" ? "Purchase request" : "Already paid"} · {CATEGORY_LABEL[e.category]}
                    {e.spentOn && ` · ${formatDate(e.spentOn)}`}
                    {e.className && ` · ${e.className}`}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <Amounts e={e} />
                  <Badge variant={STATE[e.state].variant}>{STATE[e.state].label}</Badge>
                </div>
              </div>
              {e.state === "authorised" && !e.hasReceipt && (
                <p className="text-xs">Buy it, then add the receipt so it can be accepted.</p>
              )}
              {e.state === "reimbursed" && e.reimbursedRef && (
                <p className="text-muted-foreground text-xs">
                  Paid back {formatDate(e.reimbursedAt)}, reference {e.reimbursedRef}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <ReceiptButton e={e} />
                {e.state === "pending" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setEditing(e)}
                  >
                    Edit
                  </Button>
                )}
                {e.state === "authorised" && !e.hasReceipt && (
                  <Button type="button" size="sm" className="h-8 text-xs" onClick={() => setReceiptFor(e)}>
                    Add the receipt
                  </Button>
                )}
                {(e.state === "pending" || (e.state === "authorised" && !e.hasReceipt)) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs"
                    disabled={busy === e.id}
                    onClick={() => void withdraw(e)}
                  >
                    Withdraw
                  </Button>
                )}
              </div>
              <History e={e} />
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <RequestDialog
          key={editing === "new" ? "new" : editing.id}
          request={editing === "new" ? null : editing}
          classes={classes}
          me={me}
          onClose={() => setEditing(null)}
        />
      )}
      {receiptFor && (
        <ReceiptDialog key={receiptFor.id} request={receiptFor} me={me} onClose={() => setReceiptFor(null)} />
      )}
    </div>
  );
}

function ReceiptInput({ file, onFile }: { file: File | null; onFile: (f: File | null) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor="expense-receipt">Receipt</Label>
      <Input
        id="expense-receipt"
        type="file"
        // Phones offer the camera for images.
        accept="image/*,application/pdf"
        className="text-base sm:text-sm"
        onChange={(ev) => onFile(ev.target.files?.[0] ?? null)}
      />
      {file && <p className="text-muted-foreground text-xs">{file.name}</p>}
    </div>
  );
}

function RequestDialog({
  request,
  classes,
  me,
  onClose,
}: {
  request: ExpenseView | null;
  classes: { id: string; name: string }[];
  me: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [kind, setKind] = useState(request?.kind ?? "paid");
  const [category, setCategory] = useState<ExpenseCategory>(request?.category ?? "stationery");
  const [title, setTitle] = useState(request?.title ?? "");
  const [amount, setAmount] = useState(request ? String(request.amount) : "");
  const [spentOn, setSpentOn] = useState(request?.spentOn ?? "");
  const [classId, setClassId] = useState(request?.classId ?? "");
  const [payer, setPayer] = useState(request?.payer ?? "me");
  const [ref, setRef] = useState(request?.externalRef ?? "");
  const [note, setNote] = useState(request?.note ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    let receipt: { path: string; name: string } | null = null;
    if (file) {
      const up = await uploadReceipt(me, file).catch(() => ({ error: "Could not upload the receipt. Try again." }));
      if ("error" in up) {
        setSaving(false);
        return toast.error(up.error);
      }
      receipt = up;
    }
    const result = await submitExpenseAction({
      id: request?.id ?? null,
      version: request?.version ?? 0,
      kind,
      category,
      title,
      note,
      amount: Number(amount),
      spent_on: spentOn || null,
      class_id: classId || null,
      payer,
      external_ref: ref,
      // Null keeps the receipt already sent.
      receipt_path: receipt?.path ?? null,
      receipt_name: receipt?.name ?? null,
    }).catch(() => NETWORK as ActionResult<{ id: string }>);
    setSaving(false);
    if (!result.ok) {
      if (receipt) void removeUpload(receipt.path);
      return toast.error(result.error);
    }
    toast.success(result.message);
    onClose();
    router.refresh();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{request ? "Change request" : "New request"}</DialogTitle>
          <DialogDescription>
            Printing and Speed Post costs are recorded in Tutes and Speed Post, not here.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="sr-only">What kind of request</legend>
            {(
              [
                ["paid", "I already paid"],
                ["purchase", "Ask before buying"],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                type="button"
                variant={kind === value ? "default" : "outline"}
                aria-pressed={kind === value}
                onClick={() => setKind(value)}
              >
                {label}
              </Button>
            ))}
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="expense-title">What it is for</Label>
            <Input
              id="expense-title"
              className="text-base sm:text-sm"
              maxLength={150}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="expense-amount">Amount (Rs.)</Label>
              <Input
                id="expense-amount"
                type="number"
                inputMode="decimal"
                min={1}
                step="0.01"
                className="text-base tabular-nums sm:text-sm"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="expense-category">Type</Label>
              <NativeSelect
                id="expense-category"
                className="text-base sm:text-sm"
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              >
                {Object.entries(CATEGORY_LABEL).map(([value, label]) => (
                  <NativeSelectOption key={value} value={value}>
                    {label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            {kind === "paid" && (
              <div className="space-y-1.5">
                <Label htmlFor="expense-date">Date paid</Label>
                <Input
                  id="expense-date"
                  type="date"
                  max={today()}
                  className="text-base sm:text-sm"
                  value={spentOn}
                  onChange={(e) => setSpentOn(e.target.value)}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="expense-payer">Who pays</Label>
              <NativeSelect
                id="expense-payer"
                className="text-base sm:text-sm"
                value={payer}
                onChange={(e) => setPayer(e.target.value as "me" | "organisation")}
              >
                <NativeSelectOption value="me">I pay, and get it back</NativeSelectOption>
                <NativeSelectOption value="organisation">The institute pays directly</NativeSelectOption>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="expense-class">Class (optional)</Label>
              <NativeSelect
                id="expense-class"
                className="text-base sm:text-sm"
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
              >
                <NativeSelectOption value="">Not for one class</NativeSelectOption>
                {classes.map((c) => (
                  <NativeSelectOption key={c.id} value={c.id}>
                    {c.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="expense-ref">Bill or invoice number</Label>
              <Input
                id="expense-ref"
                className="text-base sm:text-sm"
                maxLength={100}
                value={ref}
                onChange={(e) => setRef(e.target.value)}
              />
            </div>
          </div>
          {kind === "paid" && <ReceiptInput file={file} onFile={setFile} />}
          {kind === "paid" && request?.hasReceipt && !file && (
            <p className="text-muted-foreground text-xs">The receipt you sent stays unless you choose a new one.</p>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="expense-note">Note (optional)</Label>
            <Textarea
              id="expense-note"
              rows={2}
              maxLength={1000}
              className="text-base sm:text-sm"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" disabled={saving || !title.trim() || !(Number(amount) > 0)} onClick={() => void save()}>
            {saving && <Loader2Icon className="animate-spin" />} {request ? "Save changes" : "Send request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReceiptDialog({ request, me, onClose }: { request: ExpenseView; me: string; onClose: () => void }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [actual, setActual] = useState(String(request.authorisedAmount ?? request.amount));
  const [spentOn, setSpentOn] = useState("");
  const [ref, setRef] = useState(request.externalRef);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!file) return;
    setSaving(true);
    const up = await uploadReceipt(me, file).catch(() => ({ error: "Could not upload the receipt. Try again." }));
    if ("error" in up) {
      setSaving(false);
      return toast.error(up.error);
    }
    const result = await addExpenseReceiptAction({
      id: request.id,
      version: request.version,
      receipt_path: up.path,
      receipt_name: up.name,
      actual: Number(actual),
      spent_on: spentOn,
      external_ref: ref,
    }).catch(() => NETWORK);
    setSaving(false);
    if (!result.ok) {
      void removeUpload(up.path);
      return toast.error(result.error);
    }
    toast.success(result.message);
    onClose();
    router.refresh();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add the receipt</DialogTitle>
          <DialogDescription>{request.title}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <ReceiptInput file={file} onFile={setFile} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="receipt-actual">What it cost (Rs.)</Label>
              <Input
                id="receipt-actual"
                type="number"
                inputMode="decimal"
                min={1}
                step="0.01"
                className="text-base tabular-nums sm:text-sm"
                value={actual}
                onChange={(e) => setActual(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="receipt-date">Date paid</Label>
              <Input
                id="receipt-date"
                type="date"
                max={today()}
                className="text-base sm:text-sm"
                value={spentOn}
                onChange={(e) => setSpentOn(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="receipt-ref">Bill or invoice number</Label>
            <Input
              id="receipt-ref"
              className="text-base sm:text-sm"
              maxLength={100}
              value={ref}
              onChange={(e) => setRef(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            type="button"
            disabled={saving || !file || !spentOn || !(Number(actual) > 0)}
            onClick={() => void save()}
          >
            {saving && <Loader2Icon className="animate-spin" />} Send receipt
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Income & profit → the main admins' queue of requests to decide and reimburse. */
export function ExpenseQueue({ requests, me }: { requests: ExpenseView[]; me: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<{ id: string; mode: "decline" | "reimburse" } | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const waiting = requests.filter(
    (e) =>
      e.state === "pending" ||
      (e.state === "authorised" && e.hasReceipt) ||
      (e.state === "accepted" && e.payer === "me"),
  );
  const awaitingReceipt = requests.filter((e) => e.state === "authorised" && !e.hasReceipt);

  const decide = async (e: ExpenseView, decision: "authorise" | "accept_receipt" | "decline" | "reimburse") => {
    setBusy(e.id);
    const result = await decideExpenseAction({
      id: e.id,
      version: e.version,
      decision,
      note: decision === "decline" ? text : "",
      amount: null,
      reference: decision === "reimburse" ? text : null,
    }).catch(() => NETWORK);
    setBusy(null);
    if (!result.ok) return toast.error(result.error);
    toast.success(result.message);
    setOpen(null);
    setText("");
    router.refresh();
  };

  if (waiting.length === 0 && awaitingReceipt.length === 0) {
    return <p className="text-muted-foreground text-sm">No requests are waiting.</p>;
  }

  return (
    <div className="space-y-4">
      <ul className="divide-y rounded-xl border">
        {waiting.map((e) => {
          const own = e.requestedBy === me;
          const receiptWaiting =
            (e.kind === "paid" && e.state === "pending") || (e.state === "authorised" && e.hasReceipt);
          return (
            <li key={e.id} className="space-y-2 px-4 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-medium">{e.title}</p>
                  <p className="text-muted-foreground text-xs">
                    {e.requesterName} · {e.kind === "purchase" ? "purchase request" : "already paid"} ·{" "}
                    {CATEGORY_LABEL[e.category]}
                    {e.spentOn && ` · ${formatDate(e.spentOn)}`}
                    {e.className && ` · ${e.className}`}
                    {e.externalRef && ` · ref ${e.externalRef}`}
                    {e.payer === "organisation" && " · the institute pays"}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <Amounts e={e} />
                  <Badge variant={STATE[e.state].variant}>{STATE[e.state].label}</Badge>
                </div>
              </div>
              {e.duplicates.length > 0 && (
                <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                  <AlertTriangleIcon className="size-3.5 shrink-0" />
                  Looks like {e.duplicates.slice(0, 2).join(", ")}: same amount and date, or the same bill number
                </p>
              )}
              {e.note && <p className="text-muted-foreground text-xs">{e.note}</p>}
              {own ? (
                <p className="text-muted-foreground text-xs">Your own request: another main admin decides it.</p>
              ) : open?.id === e.id ? (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    autoFocus
                    aria-label={open.mode === "decline" ? "Why it is declined" : "Transfer or cash reference"}
                    placeholder={open.mode === "decline" ? "Why it is declined" : "Transfer or cash reference"}
                    className="text-base sm:text-sm"
                    maxLength={open.mode === "decline" ? 1000 : 100}
                    value={text}
                    onChange={(ev) => setText(ev.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={open.mode === "decline" ? "destructive" : "default"}
                      disabled={busy === e.id || text.trim().length < (open.mode === "decline" ? 3 : 1)}
                      onClick={() => void decide(e, open.mode)}
                    >
                      {open.mode === "decline" ? "Decline" : "Record"}
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <ReceiptButton e={e} />
                  {e.kind === "purchase" && e.state === "pending" && (
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 text-xs"
                      disabled={busy === e.id}
                      onClick={() => void decide(e, "authorise")}
                    >
                      Authorise
                    </Button>
                  )}
                  {receiptWaiting && (
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 text-xs"
                      disabled={busy === e.id}
                      onClick={() => void decide(e, "accept_receipt")}
                    >
                      Accept the receipt
                    </Button>
                  )}
                  {e.state === "accepted" && (
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => {
                        setText("");
                        setOpen({ id: e.id, mode: "reimburse" });
                      }}
                    >
                      Record reimbursement
                    </Button>
                  )}
                  {(e.state === "pending" || e.state === "authorised") && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-destructive hover:text-destructive h-8 text-xs"
                      onClick={() => {
                        setText("");
                        setOpen({ id: e.id, mode: "decline" });
                      }}
                    >
                      Decline
                    </Button>
                  )}
                </div>
              )}
              <History e={e} />
            </li>
          );
        })}
      </ul>
      {awaitingReceipt.length > 0 && (
        <p className="text-muted-foreground text-xs">
          Authorised and waiting for the receipt:{" "}
          {awaitingReceipt.map((e) => `${e.title} (${e.requesterName})`).join(", ")}
        </p>
      )}
    </div>
  );
}
