// Pattern from Aceternity UI, Keyboard (https://ui.aceternity.com/components/keyboard).
// Rewritten: flat keys, no sounds, and only the keys that do something are lit.

import { cn } from "@/lib/utils";

const ROWS = [
  ["Esc", ..."1234567890", "Delete"],
  ["Tab", ..."QWERTYUIOP"],
  ["Caps", ..."ASDFGHJKL", "Enter"],
  ["Shift", ..."ZXCVBNM", ".", "/", "↑"],
];
const WIDE = new Set(["Esc", "Delete", "Tab", "Caps", "Enter", "Shift"]);

export function Keyboard({ lit, className }: { lit: string[]; className?: string }) {
  return (
    <div aria-hidden className={cn("bg-muted grid gap-1 rounded-xl border p-2", className)}>
      {ROWS.map((keys) => (
        <div key={keys[0]} className="flex gap-1">
          {keys.map((k) => (
            <span
              key={k}
              className={cn(
                "grid h-8 min-w-0 flex-1 place-items-center rounded-md border text-xs",
                WIDE.has(k) && "flex-[1.6]",
                lit.includes(k)
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-background text-muted-foreground/60 border-border",
              )}
            >
              {k}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
