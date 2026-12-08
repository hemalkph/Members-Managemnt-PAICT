import { cn } from "@/lib/utils";

export type ShareTone = "accent" | "success" | "warning" | "destructive" | "muted" | "neutral";
export type SharePart = { key: string; label: string; value: number; tone: ShareTone };

const FILL: Record<ShareTone, string> = {
  accent: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive/70",
  neutral: "bg-muted-foreground/50",
  muted: "bg-muted-foreground/25",
};

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

/** One bar split into parts, with a row per part underneath. Rows become buttons with `onSelect`. */
export function ShareBar({
  parts,
  label,
  onSelect,
  rows = true,
}: {
  parts: SharePart[];
  label: string;
  onSelect?: (key: string) => void;
  rows?: boolean;
}) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  return (
    <div className="space-y-4">
      <div className="bg-muted flex h-3 w-full overflow-hidden rounded-full" role="img" aria-label={label}>
        {total > 0 &&
          parts
            .filter((p) => p.value > 0)
            .map((p) => <span key={p.key} className={cn("h-full", FILL[p.tone])} style={{ width: `${(p.value / total) * 100}%` }} />)}
      </div>
      {rows && (
        <ul className="space-y-0.5">
          {parts.map((p) => {
            const body = (
              <>
                <span className={cn("size-2 shrink-0 rounded-full", FILL[p.tone])} aria-hidden />
                <span className="min-w-0 flex-1 truncate">{p.label}</span>
                <span className="font-mono tabular-nums">{p.value.toLocaleString()}</span>
                <span className="text-muted-foreground w-14 text-right font-mono text-xs tabular-nums">{pct(p.value, total)}%</span>
              </>
            );
            const cls = "flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm";
            return (
              <li key={p.key}>
                {onSelect ? (
                  <button
                    type="button"
                    onClick={() => onSelect(p.key)}
                    className={cn(cls, "hover:bg-muted focus-visible:ring-ring/50 transition-colors outline-none focus-visible:ring-2")}
                  >
                    {body}
                  </button>
                ) : (
                  <div className={cls}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
