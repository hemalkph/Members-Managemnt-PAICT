import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { VERDICT_TEXT_CLASS } from "@/components/tutes/booklet-emblem";
import type { ShelfVerdictTone } from "@/lib/tutes/helpers";
import { cn } from "@/lib/utils";

/**
 * The bin tag clipped to the shelf's aluminum rail: the booklet's code and how many copies are on the shelf.
 * The dot carries the verdict colour, so a tall stack that is still short reads as short.
 */
export function BinTag({
  code,
  count,
  tone,
  selected = false,
  className,
}: {
  code: string;
  /** Null while the shelf is not counted. */
  count: number | null;
  tone: ShelfVerdictTone;
  selected?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "bg-background/92 border-foreground/12 inline-flex h-6 max-w-full items-center gap-1.5 rounded-md border px-2 text-xs shadow-[0_1px_2px_rgb(15_23_42/0.14),inset_0_1px_0_rgb(255_255_255/0.75)] transition-[box-shadow,border-color]",
        "dark:bg-card/90 dark:border-white/14 dark:shadow-[0_1px_3px_rgb(0_0_0/0.55),inset_0_1px_0_rgb(255_255_255/0.12)]",
        selected && "ring-ring/60 border-primary/50 ring-2",
        className,
      )}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full bg-current", VERDICT_TEXT_CLASS[tone])} />
      {code && <span className="text-muted-foreground min-w-0 truncate font-mono">{code}</span>}
      {count === null ? <span className="font-mono">?</span> : <SlidingNumber number={count} />}
    </span>
  );
}
