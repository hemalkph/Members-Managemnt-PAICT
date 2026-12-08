import { cn } from "@/lib/utils";

export type DotTone = "success" | "warning" | "destructive" | "info" | "muted";

const DOT: Record<DotTone, string> = {
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
  info: "bg-primary",
  muted: "bg-muted-foreground/40",
};

/** How a submission's status reads everywhere: Waiting, Approved, Sent back. */
export const SUBMISSION_STATUS = {
  pending: { label: "Waiting", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Sent back", tone: "destructive" },
} as const satisfies Record<string, { label: string; tone: DotTone }>;

/** A small coloured dot and a word, instead of a coloured pill. */
export function StatusDot({ tone, label, className }: { tone: DotTone; label: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm whitespace-nowrap", className)}>
      <span
        className={cn("size-2 shrink-0 rounded-full transition-colors duration-200 ease-(--ease-desk)", DOT[tone])}
        aria-hidden
      />
      {label}
    </span>
  );
}
