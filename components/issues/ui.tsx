"use client";

import { useRef, useState, type ComponentProps, type ReactNode } from "react";
import { CheckIcon, ChevronDownIcon, CopyIcon, MessageCircleIcon, SmartphoneIcon, StarIcon } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { Avatar } from "@/components/fx/people";
import { KIND_TINT } from "@/lib/issues/tint";
import { ISSUE_KINDS, ISSUE_STATUSES, KIND, STATUS, type IssueKind, type IssueStatus, type Teammate } from "@/lib/issues/types";
import { whatsAppLink } from "@/lib/tasks/whatsapp";
import { cn } from "@/lib/utils";

export const FOCUS = "focus-visible:ring-ring/60 outline-none focus-visible:ring-2";

/** Fields are 16px on phones, so the phone does not zoom in, and the sheet's own size on a laptop. */
export const FIELD = cn(
  "border-input bg-background placeholder:text-muted-foreground h-10 w-full min-w-0 rounded-md border px-2 text-base transition-colors md:h-7 md:text-sm",
  FOCUS,
);

export function Btn({ tone = "soft", className, ...props }: ComponentProps<"button"> & { tone?: "main" | "soft" | "plain" }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-[color,background-color,transform] active:scale-[0.98] disabled:opacity-50 md:h-8 md:text-sm [&_svg]:size-4",
        FOCUS,
        tone === "main" && "bg-primary text-primary-foreground hover:bg-primary/90",
        tone === "soft" && "bg-card hover:bg-accent border",
        tone === "plain" && "hover:bg-accent",
        className,
      )}
      {...props}
    />
  );
}

export const STATUS_TINT: Record<IssueStatus, string> = {
  pending: "bg-amber-400/25 text-amber-900 dark:bg-amber-400/20 dark:text-amber-200",
  in_progress: "bg-blue-500/15 text-blue-800 dark:bg-blue-400/22 dark:text-blue-200",
  blocked: "bg-red-500/14 text-red-800 dark:bg-red-400/22 dark:text-red-200",
  resolved: "bg-emerald-500/16 text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-200",
};

/** Empty, half, stopped, done: the status reads without its colour too. */
export function StatusMark({ status, className }: { status: IssueStatus; className?: string }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden className={cn("size-3 shrink-0", className)} fill="none" stroke="currentColor" strokeWidth="1.5">
      {status === "resolved" ? (
        <>
          <circle cx="6" cy="6" r="5.25" fill="currentColor" stroke="none" />
          <path d="M3.8 6.2 5.4 7.7 8.3 4.5" stroke="var(--card)" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <circle cx="6" cy="6" r="4.75" />
          {status === "in_progress" && <path d="M6 3.2a2.8 2.8 0 0 1 0 5.6Z" fill="currentColor" stroke="none" />}
          {status === "blocked" && <path d="M3.8 6h4.4" strokeLinecap="round" />}
        </>
      )}
    </svg>
  );
}

const CHIP = "inline-flex h-6 max-w-full items-center gap-1.5 rounded-md px-1.5 text-xs whitespace-nowrap";
export const KindTag = ({ kind }: { kind: IssueKind }) => <span className={cn(CHIP, KIND_TINT[kind])}>{KIND[kind].label}</span>;
export const StatusTag = ({ status }: { status: IssueStatus }) => (
  <span className={cn(CHIP, "rounded-full px-2", STATUS_TINT[status])}>
    <StatusMark status={status} />
    {STATUS[status]}
  </span>
);

/** The student sent it in themself. In a narrow cell only the icon, so the name keeps its room. */
export const FromStudent = ({ small }: { small?: boolean }) => (
  <span title="From student" className={cn("text-primary inline-flex h-5 shrink-0 items-center text-xs whitespace-nowrap", !small && "bg-primary/12 rounded-md px-1.5")}>
    {small && <SmartphoneIcon aria-hidden className="size-3.5" />}
    <span className={small ? "sr-only" : undefined}>From student</span>
  </span>
);

export const Stars = ({ n }: { n: number }) => (
  <span className="inline-flex items-center gap-1 tabular-nums">
    <StarIcon aria-hidden className="size-3.5 fill-amber-400 text-amber-500" />
    {n} <span className="sr-only">of 5 stars</span>
  </span>
);

export const Face = ({ name, className }: { name: string; className?: string }) => (
  <Avatar name={name} className={cn("size-5 text-[10px] font-medium", className)} />
);

export type Option = { value: string; label: string; show?: ReactNode; note?: ReactNode };

/** The cell itself is the button, and its list has the same coloured labels as the sheet. */
export function PickMenu({
  label,
  value,
  options,
  onPick,
  children,
  className,
  open,
  onOpenChange,
  focusAfter,
  field,
}: {
  label: string;
  value: string | null;
  options: Option[];
  onPick: (value: string) => void;
  children: ReactNode;
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Moves typing on after a choice. */
  focusAfter?: () => void;
  /** Its name in the form for a new issue. */
  field?: string;
}) {
  const picked = useRef(false);
  const current = useRef<HTMLDivElement>(null);
  // Starts on the present choice, so Enter twice changes nothing. Radix hands this on but leaves it out of its types.
  const entry = {
    onEntryFocus: (e: Event) => {
      if (!current.current) return;
      e.preventDefault();
      current.current.focus();
    },
  };
  return (
    <DropdownMenu.Root modal={false} open={open} onOpenChange={onOpenChange}>
      <DropdownMenu.Trigger asChild>
        <button type="button" data-cell data-new={field} aria-label={label} className={cn("group/pick rounded-md", FOCUS, className)}>
          {children}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          collisionPadding={12}
          data-lenis-prevent
          // No closing animation: the menu would hold the cursor until it ends.
          className="bg-popover data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-1 z-[60] max-h-72 min-w-40 overflow-y-auto rounded-lg border p-1 shadow-md duration-150"
          {...entry}
          onCloseAutoFocus={(e) => {
            if (picked.current && focusAfter) e.preventDefault();
            picked.current = false;
          }}
        >
          {options.map((o) => (
            <DropdownMenu.Item
              key={o.value}
              ref={o.value === value ? current : undefined}
              textValue={o.label}
              onSelect={() => {
                picked.current = true;
                if (o.value !== value) onPick(o.value);
                // Now, not when the menu is gone: the next letters are already coming.
                focusAfter?.();
              }}
              className="data-highlighted:bg-accent flex min-h-10 cursor-default items-center gap-2 rounded-md px-2 text-sm outline-none md:min-h-8"
            >
              {o.show ?? o.label}
              {o.note && <span className="text-muted-foreground text-xs">{o.note}</span>}
              {o.value === value && <CheckIcon className="ml-auto size-3.5 shrink-0" />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const Arrow = () => (
  <ChevronDownIcon aria-hidden className="ml-auto size-3 shrink-0 opacity-50 transition-opacity group-hover/pick:opacity-100" />
);

export function StatusPick({ status, label, onPick }: { status: IssueStatus; label: string; onPick: (s: IssueStatus) => void }) {
  return (
    <PickMenu
      label={`${label}: ${STATUS[status]}`}
      value={status}
      options={ISSUE_STATUSES.map((s) => ({ value: s, label: STATUS[s], show: <StatusTag status={s} /> }))}
      onPick={(s) => onPick(s as IssueStatus)}
      className={cn(CHIP, "h-8 w-full rounded-full px-2 md:h-6", STATUS_TINT[status])}
    >
      <StatusMark status={status} />
      {STATUS[status]}
      <Arrow />
    </PickMenu>
  );
}

export function KindPick({
  kind,
  label,
  onPick,
  ...more
}: { kind: IssueKind | null; label: string; onPick: (k: IssueKind) => void } & Partial<
  Pick<ComponentProps<typeof PickMenu>, "open" | "onOpenChange" | "focusAfter" | "field" | "className">
>) {
  const { className, ...rest } = more;
  return (
    <PickMenu
      label={`${label}: ${kind ? KIND[kind].label : "not chosen"}`}
      value={kind}
      options={ISSUE_KINDS.map((k) => ({ value: k, label: KIND[k].label, show: <KindTag kind={k} /> }))}
      onPick={(k) => onPick(k as IssueKind)}
      className={cn(CHIP, "h-8 w-full md:h-6", kind ? KIND_TINT[kind] : "border-input bg-background text-muted-foreground border", className)}
      {...rest}
    >
      {kind ? KIND[kind].label : "Category"}
      <Arrow />
    </PickMenu>
  );
}

export function HolderPick({
  holder,
  team,
  me,
  label,
  onPick,
  className,
}: {
  holder: Teammate | null;
  team: Teammate[];
  me: string;
  label: string;
  onPick: (id: string | null) => void;
  className?: string;
}) {
  // Myself first: it is the usual choice.
  const people = [...team].sort((a, b) => Number(b.id === me) - Number(a.id === me));
  return (
    <PickMenu
      label={`${label}: ${holder?.name ?? "anyone"}`}
      value={holder?.id ?? ""}
      options={[
        ...people.map((t) => ({
          value: t.id,
          label: t.id === me ? "Me" : t.name,
          show: (
            <>
              <Face name={t.name} />
              {t.id === me ? "Me" : t.name}
            </>
          ),
        })),
        { value: "", label: "Anyone" },
      ]}
      onPick={(v) => onPick(v || null)}
      className={cn("inline-flex h-8 w-full items-center gap-1.5 px-1 text-sm whitespace-nowrap md:h-6", className)}
    >
      {holder ? (
        <>
          <Face name={holder.name} />
          <span className="truncate">{holder.id === me ? "Me" : holder.name.split(" ")[0]}</span>
        </>
      ) : (
        <span className="text-muted-foreground">Anyone</span>
      )}
      <Arrow />
    </PickMenu>
  );
}

/** A cell with words in it. Press it, type, Enter. Escape leaves it as it was. */
export function TextCell({
  value,
  label,
  empty = "",
  locked,
  onSave,
  className,
  inputMode,
  maxLength = 40,
  startEmpty,
  wrap,
}: {
  value: string;
  label: string;
  /** Shown while there is nothing. */
  empty?: string;
  /** Why this person cannot change it. */
  locked?: string;
  onSave: (value: string) => Promise<boolean>;
  className?: string;
  inputMode?: "numeric" | "tel";
  maxLength?: number;
  /** A note: typing makes a new one, the old one stays. */
  startEmpty?: boolean;
  wrap?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);

  /** Back to the cell at once, unless the person has gone on to something else while it was saving. */
  const close = () => {
    const stay = document.activeElement === input.current;
    flushSync(() => setText(null));
    if (stay) button.current?.focus({ preventScroll: true });
  };
  const save = async () => {
    if (text === null || busy) return;
    const next = text.trim();
    if (next === (startEmpty ? "" : value.trim())) return close();
    setBusy(true);
    const ok = await onSave(next);
    setBusy(false);
    if (ok) close();
  };

  if (text !== null)
    return (
      <input
        ref={input}
        autoFocus
        value={text}
        aria-label={label}
        inputMode={inputMode}
        maxLength={maxLength}
        readOnly={busy}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={() => void save()}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void save();
          } else if (e.key === "Escape") close();
        }}
        className={cn(FIELD, className)}
      />
    );
  return (
    <button
      ref={button}
      type="button"
      data-cell
      aria-label={`${label}: ${value || empty || "empty"}${locked ? `. ${locked}` : ""}`}
      aria-disabled={locked ? true : undefined}
      title={locked ?? (value.length > 24 ? value : undefined)}
      onClick={() => !locked && setText(startEmpty ? "" : value)}
      className={cn(
        "block min-h-7 w-full rounded-md px-1 text-left",
        wrap ? "break-words" : "truncate",
        locked ? "cursor-default" : "hover:bg-accent cursor-text",
        !value && "text-muted-foreground",
        FOCUS,
        className,
      )}
    >
      {value || empty || "\u00a0"}
    </button>
  );
}

/** A filter that is on or off. */
export const Toggle = ({ on, className, ...props }: ComponentProps<"button"> & { on: boolean }) => (
  <Btn tone="soft" aria-pressed={on} className={cn("px-2.5 font-normal", on && "border-primary/50 bg-primary/12 text-foreground", className)} {...props} />
);

export const copy = (text: string, what: string) =>
  void navigator.clipboard.writeText(text).then(
    () => toast(`${what} copied`),
    () => toast.error(`${what} could not be copied`),
  );

const TELL = cn("hover:bg-foreground/10 inline-flex h-9 items-center gap-1 rounded-md px-2 text-xs font-medium whitespace-nowrap transition-colors sm:h-7 [&_svg]:size-3.5", FOCUS);
/** The message for the student: straight into WhatsApp when we have the number, or copied. */
export function Tell({ phone, message, className }: { phone: string | null; message: string; className?: string }) {
  return (
    <>
      {phone && (
        <a href={whatsAppLink(phone, message)} target="_blank" rel="noreferrer" className={cn(TELL, className)}>
          <MessageCircleIcon /> WhatsApp
        </a>
      )}
      <button type="button" className={cn(TELL, className)} onClick={() => copy(message, "Message")}>
        <CopyIcon /> Copy message
      </button>
    </>
  );
}
