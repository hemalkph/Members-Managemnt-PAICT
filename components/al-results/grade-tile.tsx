import { CHECK_STATUS_META, gradeTone, type AlCheckStatus } from "@/lib/al-results/types";
import { cn } from "@/lib/utils";

const SIZE = {
  sm: "h-6 min-w-6 px-1 text-xs rounded-md",
  md: "h-8 min-w-8 px-1.5 text-sm rounded-md",
  lg: "h-11 min-w-11 px-2 text-base rounded-lg",
} as const;

const TONE = {
  top: "bg-primary text-primary-foreground",
  pass: "bg-muted text-foreground",
  fail: "bg-destructive/10 text-destructive",
  none: "bg-muted text-muted-foreground",
} as const;

/**
 * A grade letter set as a small square tile, the way it sits on a results sheet.
 * With onSelect it is a toggle button; unselected toggles stay outlined so the chosen one reads.
 */
export function GradeTile({
  grade,
  size = "sm",
  selected,
  onSelect,
  label,
  disabled,
}: {
  grade: string;
  size?: keyof typeof SIZE;
  selected?: boolean;
  onSelect?: () => void;
  label?: string;
  disabled?: boolean;
}) {
  const text = grade || "–";
  const base = "inline-flex shrink-0 items-center justify-center font-mono font-medium tabular-nums";

  if (!onSelect) {
    return (
      <span className={cn(base, SIZE[size], TONE[gradeTone(grade)])} aria-label={label}>
        {text}
      </span>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={Boolean(selected)}
      aria-label={label}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        base,
        SIZE[size],
        "focus-visible:ring-ring/50 transition-colors outline-none focus-visible:ring-[3px] disabled:opacity-50",
        selected
          ? TONE[gradeTone(grade) === "none" ? "pass" : gradeTone(grade)]
          : "border-border bg-background text-foreground hover:bg-muted border",
      )}
    >
      {text}
    </button>
  );
}

const DOT = {
  muted: "bg-muted-foreground/50",
  info: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
} as const;

/** A checking status as a small dot and its short word. */
export function StatusDot({ status, className }: { status: AlCheckStatus; className?: string }) {
  const meta = CHECK_STATUS_META[status];
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm whitespace-nowrap", className)} title={meta.label}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", DOT[meta.tone])} />
      {meta.shortLabel}
    </span>
  );
}
