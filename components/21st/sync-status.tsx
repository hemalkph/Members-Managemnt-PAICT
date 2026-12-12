// Pattern from Kibo UI, Status (https://www.kibo-ui.com/components/status), MIT, listed on 21st.dev.
// Rewritten: a still dot instead of the pinging one, and the app's own colours.

import { cn } from "@/lib/utils";

const DOT = {
  synced: "bg-success",
  saving: "bg-primary",
  offline: "bg-muted-foreground",
  look: "bg-warning",
} as const;

export function SyncStatus({ state, label, className }: { state: keyof typeof DOT; label: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-sm whitespace-nowrap tabular-nums", className)}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full transition-colors", DOT[state])} />
      {label}
    </span>
  );
}
