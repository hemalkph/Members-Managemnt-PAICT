"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Loader2Icon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
  WorkflowIcon,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { SyncStatus } from "@/components/21st/sync-status";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
  previewRuleAction,
  retryRunAction,
  saveRuleAction,
  setRuleStateAction,
  type PreviewRow,
} from "@/lib/actions/automation";
import {
  actionText,
  conditionText,
  dueText,
  runText,
  TRIGGER_KEYS,
  TRIGGERS,
  type RuleAction,
  type RuleBody,
  type RuleOptions,
  type RuleRun,
  type RuleView,
} from "@/lib/automation/rules";
import { formatDateTime } from "@/lib/core/format";
import type { AutomationState, AutomationTrigger } from "@/lib/supabase/database.types";
import { cn } from "@/lib/utils";
import { BLOCKER_CATEGORIES, CATEGORY_LABEL } from "@/lib/work/issues";

const NETWORK = { ok: false as const, error: "Could not reach the server. Try again." };

const STATE: Record<AutomationState, { label: string; variant: "default" | "secondary" | "outline" }> = {
  active: { label: "On", variant: "default" },
  paused: { label: "Paused", variant: "secondary" },
  draft: { label: "Draft", variant: "outline" },
  archived: { label: "Removed", variant: "outline" },
};

/** Rules tab for main admins: what each rule does, what it did lately, and the rule builder. */
export function Rules({ rules, options }: { rules: RuleView[]; options: RuleOptions }) {
  const router = useRouter();
  const [editing, setEditing] = useState<RuleView | "new" | null>(null);
  const [removing, setRemoving] = useState<RuleView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, fn: () => ReturnType<typeof setRuleStateAction>) => {
    setBusy(key);
    const result = await fn().catch(() => NETWORK);
    setBusy(null);
    if (result.ok) toast.success(result.message);
    else toast.error(result.error);
    router.refresh();
    return result.ok;
  };
  const move = (r: RuleView, next: "active" | "paused" | "archived") =>
    run(r.id, () => setRuleStateAction({ id: r.id, version: r.version, next }));

  return (
    <section aria-labelledby="rules" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id="rules" className="text-base font-medium">
            Rules
          </h2>
          <p className="text-muted-foreground text-sm">
            When something happens, send a notice in the app or give someone a task. Rules never pay, approve or send
            anything outside.
          </p>
        </div>
        <Button type="button" onClick={() => setEditing("new")}>
          <PlusIcon /> New rule
        </Button>
      </div>

      {rules.length === 0 ? (
        <EmptyState
          icon={WorkflowIcon}
          title="No rules yet"
          description="Make one, check what it would have done last week, then turn it on."
        />
      ) : (
        <ul className="space-y-3">
          {rules.map((r) => {
            const only = conditionText(r, options);
            return (
              <li key={r.id} className="bg-card space-y-3 rounded-xl border p-4">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="min-w-0 text-sm font-medium break-words">{r.name}</h3>
                  <Badge variant={STATE[r.state].variant}>{STATE[r.state].label}</Badge>
                </div>
                <div className="space-y-1 text-sm">
                  <p>{TRIGGERS[r.trigger].label}</p>
                  {only && <p className="text-muted-foreground">{only}</p>}
                  <ol className="text-muted-foreground space-y-1">
                    {r.actions.map((a, i) => (
                      <li key={i} className="break-words">
                        {actionText(a, options)}
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="flex flex-wrap gap-2">
                  {r.state === "active" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => void move(r, "paused")}
                    >
                      {busy === r.id ? <Loader2Icon className="animate-spin" /> : <PauseIcon />} Pause
                    </Button>
                  ) : (
                    <Button type="button" size="sm" disabled={busy !== null} onClick={() => void move(r, "active")}>
                      {busy === r.id ? <Loader2Icon className="animate-spin" /> : <PlayIcon />} Turn on
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => setEditing(r)}
                  >
                    <PencilIcon /> Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    disabled={busy !== null}
                    onClick={() => setRemoving(r)}
                  >
                    <Trash2Icon /> Remove
                  </Button>
                </div>
                <RunList rule={r} busy={busy} onRetry={(runId) => void run(runId, () => retryRunAction(runId))} />
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <RuleDialog rule={editing === "new" ? null : editing} options={options} onClose={() => setEditing(null)} />
      )}
      <AlertDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              It stops at once. Notices and tasks it already made stay, and its history is kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={busy !== null}
              onClick={async () => {
                if (removing && (await move(removing, "archived"))) setRemoving(null);
              }}
            >
              Remove
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

const RUN_DOT = { done: "synced", failed: "look", skipped: "offline" } as const;

function RunList({ rule, busy, onRetry }: { rule: RuleView; busy: string | null; onRetry: (id: string) => void }) {
  if (rule.runs.length === 0) {
    return rule.state === "active" ? (
      <p className="text-muted-foreground border-t pt-3 text-xs">Waiting for the first time</p>
    ) : null;
  }
  // Only the version that is running now can be tried again.
  const canRetry = (run: RuleRun) => run.state === "failed" && rule.state === "active" && run.version === rule.version;
  return (
    <div className="space-y-2 border-t pt-3">
      <h4 className="text-muted-foreground text-xs">Latest runs</h4>
      <ul className="space-y-2">
        {rule.runs.map((run) => (
          <li key={run.id} className="flex items-start justify-between gap-3 text-xs">
            <div className="min-w-0">
              <p className="break-words">{run.label}</p>
              <p className="text-muted-foreground flex flex-wrap items-center gap-x-2">
                <SyncStatus state={RUN_DOT[run.state]} label={runText(run)} className="text-xs" />
                <span className="tabular-nums">{formatDateTime(run.createdAt)}</span>
              </p>
              {run.error && run.state === "failed" && <p className="text-destructive">{run.error}</p>}
            </div>
            {canRetry(run) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy !== null}
                onClick={() => onRetry(run.id)}
              >
                {busy === run.id ? <Loader2Icon className="animate-spin" /> : <RotateCcwIcon />} Try again
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One action while it is being written: every field, so switching its kind loses nothing. */
type Draft = { kind: "notify" | "task"; title: string; to: string; days: number; note: string; high: boolean };
const EMPTY: Draft = { kind: "notify", title: "", to: "", days: 1, note: "", high: false };
// "role:<id>" or "user:<id>", as one list offers both.
const toDraft = (a: RuleAction): Draft => ({
  ...EMPTY,
  kind: a.kind,
  title: a.title,
  to: a.user_id ? `user:${a.user_id}` : a.kind === "notify" ? `role:${a.role_id}` : "",
  ...(a.kind === "task" && { days: a.due_days, note: a.note, high: a.priority === "high" }),
});
const toAction = (d: Draft): RuleAction => {
  const [kind, id] = d.to.split(":");
  return d.kind === "notify"
    ? { kind: "notify", title: d.title.trim(), ...(kind === "role" ? { role_id: id } : { user_id: id }) }
    : {
        kind: "task",
        title: d.title.trim(),
        user_id: id,
        due_days: d.days,
        note: d.note.trim(),
        priority: d.high ? "high" : "normal",
      };
};
const ready = (d: Draft) =>
  d.title.trim().length >= 2 && d.to !== "" && (d.kind === "notify" || d.to.startsWith("user:"));

const STEPS = ["When", "Then", "Check"];

function RuleDialog({ rule, options, onClose }: { rule: RuleView | null; options: RuleOptions; onClose: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [trigger, setTrigger] = useState<AutomationTrigger>(rule?.trigger ?? "blocker.raised");
  const [condition, setCondition] = useState<RuleBody["condition"]>(rule?.condition ?? {});
  const [drafts, setDrafts] = useState<Draft[]>(rule ? rule.actions.map(toDraft) : [EMPTY]);
  const [name, setName] = useState(rule?.name ?? "");
  const [preview, setPreview] = useState<{ rows: PreviewRow[] } | { error: string } | null>(null);
  const [saving, setSaving] = useState<"draft" | "on" | null>(null);

  const body = (): RuleBody => ({ trigger, condition, actions: drafts.map(toAction) });
  const set = <K extends keyof RuleBody["condition"]>(key: K, value: string) =>
    setCondition(value ? { [key]: value as RuleBody["condition"][K], ...rest(condition, key) } : rest(condition, key));
  const change = (i: number, patch: Partial<Draft>) =>
    setDrafts(drafts.map((d, n) => (n === i ? { ...d, ...patch } : d)));

  const check = async () => {
    setStep(2);
    setPreview(null);
    const result = await previewRuleAction(body()).catch(() => NETWORK);
    setPreview(result.ok ? { rows: result.data ?? [] } : { error: result.error });
  };
  const save = async (activate: boolean) => {
    setSaving(activate ? "on" : "draft");
    const result = await saveRuleAction({
      ...body(),
      id: rule?.id ?? null,
      version: rule?.version ?? null,
      name,
      activate,
    }).catch(() => NETWORK);
    setSaving(null);
    if (!result.ok) return void toast.error(result.error);
    toast.success(result.message);
    onClose();
    router.refresh();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{rule ? "Edit rule" : "New rule"}</DialogTitle>
          <DialogDescription>
            {rule ? "Saving makes a new version. What it already did stays." : "Nothing runs until you turn it on."}
          </DialogDescription>
        </DialogHeader>

        <ol className="flex gap-4 text-sm" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li
              key={s}
              aria-current={i === step ? "step" : undefined}
              className={cn("tabular-nums", i === step ? "font-medium" : "text-muted-foreground")}
            >
              {i + 1}. {s}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="sr-only">What starts the rule</legend>
              {TRIGGER_KEYS.map((t) => (
                <label
                  key={t}
                  className="has-checked:border-primary/50 has-checked:bg-primary/5 hover:bg-muted/40 flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors"
                >
                  <input
                    type="radio"
                    name="rule-trigger"
                    className="accent-primary mt-1"
                    checked={trigger === t}
                    onChange={() => {
                      setTrigger(t);
                      setCondition({});
                    }}
                  />
                  <span className="min-w-0 text-sm">
                    <span className="block">{TRIGGERS[t].label}</span>
                    <span className="text-muted-foreground block text-xs">{TRIGGERS[t].detail}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              {trigger === "library.final" && (
                <Pick
                  id="rule-medium"
                  label="Medium"
                  any="Both mediums"
                  value={condition.medium}
                  onChange={(v) => set("medium", v)}
                  list={[
                    { id: "si", name: "Sinhala" },
                    { id: "en", name: "English" },
                  ]}
                />
              )}
              {trigger === "session.published" && (
                <Pick
                  id="rule-class"
                  label="Class"
                  any="Every class"
                  value={condition.class_id}
                  onChange={(v) => set("class_id", v)}
                  list={options.classes}
                />
              )}
              {trigger === "blocker.raised" && (
                <>
                  <Pick
                    id="rule-category"
                    label="Problem"
                    any="Every problem"
                    value={condition.category}
                    onChange={(v) => set("category", v)}
                    list={BLOCKER_CATEGORIES.map((c) => ({ id: c, name: CATEGORY_LABEL[c] }))}
                  />
                  <Pick
                    id="rule-role"
                    label="Work of"
                    any="Every role"
                    value={condition.role_id}
                    onChange={(v) => set("role_id", v)}
                    list={options.roles}
                  />
                </>
              )}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            {drafts.map((d, i) => (
              <fieldset key={i} className="min-w-0 space-y-3 rounded-lg border p-3">
                <legend className="sr-only">Action {i + 1}</legend>
                <div className="flex items-center justify-between gap-3">
                  <NativeSelect
                    aria-label="What to do"
                    className="text-base sm:text-sm"
                    value={d.kind}
                    onChange={(e) => {
                      const kind = e.target.value as Draft["kind"];
                      change(i, { kind, to: kind === "task" && d.to.startsWith("role:") ? "" : d.to });
                    }}
                  >
                    <NativeSelectOption value="notify">Send a notice</NativeSelectOption>
                    <NativeSelectOption value="task">Give a task</NativeSelectOption>
                  </NativeSelect>
                  {drafts.length > 1 && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove action ${i + 1}`}
                      onClick={() => setDrafts(drafts.filter((_, n) => n !== i))}
                    >
                      <Trash2Icon />
                    </Button>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`rule-to-${i}`}>To</Label>
                  <NativeSelect
                    id={`rule-to-${i}`}
                    className="w-full text-base sm:text-sm"
                    value={d.to}
                    onChange={(e) => change(i, { to: e.target.value })}
                  >
                    <NativeSelectOption value="">
                      {d.kind === "notify" ? "Choose a role or member" : "Choose a member"}
                    </NativeSelectOption>
                    {d.kind === "notify" && (
                      <optgroup label="Everyone in a role">
                        {options.roles.map((r) => (
                          <NativeSelectOption key={r.id} value={`role:${r.id}`}>
                            {r.name}
                          </NativeSelectOption>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Members">
                      {options.members.map((m) => (
                        <NativeSelectOption key={m.id} value={`user:${m.id}`}>
                          {m.name}
                        </NativeSelectOption>
                      ))}
                    </optgroup>
                  </NativeSelect>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`rule-title-${i}`}>Title</Label>
                  <Input
                    id={`rule-title-${i}`}
                    className="text-base sm:text-sm"
                    maxLength={100}
                    placeholder={d.kind === "notify" ? "Please check this" : "Help with this"}
                    value={d.title}
                    onChange={(e) => change(i, { title: e.target.value })}
                  />
                  <p className="text-muted-foreground text-xs">The paper, class or task is added after it.</p>
                </div>
                {d.kind === "task" && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor={`rule-days-${i}`}>Days to finish</Label>
                        <Input
                          id={`rule-days-${i}`}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={30}
                          className="text-base tabular-nums sm:text-sm"
                          value={d.days}
                          onChange={(e) =>
                            change(i, { days: Math.min(30, Math.max(0, Math.round(Number(e.target.value)) || 0)) })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor={`rule-priority-${i}`}>Priority</Label>
                        <NativeSelect
                          id={`rule-priority-${i}`}
                          className="w-full text-base sm:text-sm"
                          value={d.high ? "high" : "normal"}
                          onChange={(e) => change(i, { high: e.target.value === "high" })}
                        >
                          <NativeSelectOption value="normal">Normal</NativeSelectOption>
                          <NativeSelectOption value="high">High</NativeSelectOption>
                        </NativeSelect>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`rule-note-${i}`}>Note (optional)</Label>
                      <Textarea
                        id={`rule-note-${i}`}
                        rows={2}
                        maxLength={1000}
                        className="text-base sm:text-sm"
                        value={d.note}
                        onChange={(e) => change(i, { note: e.target.value })}
                      />
                    </div>
                  </>
                )}
              </fieldset>
            ))}
            {drafts.length < 3 && (
              <Button type="button" size="sm" variant="outline" onClick={() => setDrafts([...drafts, EMPTY])}>
                <PlusIcon /> Add another action
              </Button>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rule-name">Name</Label>
              <Input
                id="rule-name"
                className="text-base sm:text-sm"
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-2" aria-live="polite">
              <h3 className="text-sm font-medium">What it would have done in the last 7 days</h3>
              <Preview preview={preview} />
            </div>
          </div>
        )}

        <DialogFooter>
          {step > 0 && (
            <Button
              type="button"
              variant="ghost"
              className="sm:mr-auto"
              disabled={saving !== null}
              onClick={() => setStep(step - 1)}
            >
              Back
            </Button>
          )}
          {step === 0 && (
            <Button type="button" onClick={() => setStep(1)}>
              Next
            </Button>
          )}
          {step === 1 && (
            <Button type="button" disabled={!drafts.every(ready)} onClick={() => void check()}>
              Next
            </Button>
          )}
          {step === 2 && (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={saving !== null || name.trim().length < 2}
                onClick={() => void save(false)}
              >
                {saving === "draft" && <Loader2Icon className="animate-spin" />} Save draft
              </Button>
              <Button
                type="button"
                disabled={saving !== null || name.trim().length < 2 || !preview || "error" in preview}
                onClick={() => void save(true)}
              >
                {saving === "on" && <Loader2Icon className="animate-spin" />} Save and turn on
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function rest(condition: RuleBody["condition"], key: keyof RuleBody["condition"]) {
  const copy = { ...condition };
  delete copy[key];
  return copy;
}

function Pick({
  id,
  label,
  any,
  value,
  onChange,
  list,
}: {
  id: string;
  label: string;
  any: string;
  value: string | undefined;
  onChange: (value: string) => void;
  list: { id: string; name: string }[];
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect
        id={id}
        className="w-full text-base sm:text-sm"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
      >
        <NativeSelectOption value="">{any}</NativeSelectOption>
        {list.map((o) => (
          <NativeSelectOption key={o.id} value={o.id}>
            {o.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

function Preview({ preview }: { preview: { rows: PreviewRow[] } | { error: string } | null }) {
  if (!preview) {
    return (
      <p className="text-muted-foreground flex items-center gap-2 text-sm">
        <Loader2Icon className="size-4 animate-spin" /> Checking last week
      </p>
    );
  }
  if ("error" in preview) return <p className="text-destructive text-sm">{preview.error}</p>;
  if (preview.rows.length === 0) {
    return <p className="text-muted-foreground text-sm">Nothing matched, so it would have stayed quiet.</p>;
  }
  return (
    <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border">
      {preview.rows.map((r, i) => (
        <li key={i} className="space-y-0.5 px-3 py-2 text-sm">
          <p className="break-words">{r.title}</p>
          <p className="text-muted-foreground text-xs break-words">
            {r.kind === "task"
              ? `Task for ${r.people[0] ?? "nobody"}, ${dueText(r.due_days ?? 0)}`
              : r.people.length
                ? `Notice to ${r.people.join(", ")}`
                : "Nobody to tell"}
            {" · "}
            <span className="tabular-nums">{formatDateTime(r.happened_at)}</span>
          </p>
          {r.problem && <p className="text-destructive text-xs">{r.problem}</p>}
        </li>
      ))}
    </ul>
  );
}
