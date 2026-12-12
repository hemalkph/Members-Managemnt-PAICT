"use client";

import { OtpInput } from "@/components/rare-ui/otp-input";
import { cn } from "@/lib/utils";

const BOXES = 6;
const SIZE = { sm: "h-6 w-5 text-xs", lg: "h-10 w-9 text-lg" } as const;

/** A student ID in joined boxes, as printed on an answer paper. Six dashed boxes mean there is no ID yet. */
export function IndexBoxes({
  no,
  size = "sm",
  editable = false,
  invalid,
  onChange,
  className,
}: {
  no: string | null;
  size?: keyof typeof SIZE;
  /** Type into the boxes. Only for six digit IDs. */
  editable?: boolean;
  invalid?: boolean;
  onChange?: (no: string) => void;
  className?: string;
}) {
  if (editable) {
    return (
      <OtpInput
        aria-label="Student ID"
        defaultValue={no ?? ""}
        onChange={onChange}
        invalid={invalid}
        className={className}
      />
    );
  }
  // A long ID stays in one box, so it never pushes the name away.
  const cells = !no ? Array<string>(BOXES).fill("") : no.length > 8 ? [no] : [...no];
  return (
    <span role="img" aria-label={no ? `Student ID ${no}` : "No student ID"} className={cn("inline-flex", className)}>
      {cells.map((c, i) => (
        <span
          key={i}
          className={cn(
            "border-foreground/20 -ml-px inline-grid place-items-center border font-mono tabular-nums first:ml-0 first:rounded-l-sm last:rounded-r-sm",
            SIZE[size],
            !no && "border-dashed",
            cells.length === 1 && "w-auto px-1.5",
          )}
        >
          {c}
        </span>
      ))}
    </span>
  );
}
