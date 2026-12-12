// Magic UI, Striped Pattern (https://magicui.design/docs/components/striped-pattern), MIT, (c) Magic UI.
// Trimmed to one direction. Hatching always means "nothing here yet" (no ID, no mark), never decoration.

import { useId } from "react";
import { cn } from "@/lib/utils";

export function StripedPattern({ size = 6, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg aria-hidden className={cn("pointer-events-none absolute inset-0 size-full stroke-[1.5]", className)}>
      <defs>
        <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
          <line x1="0" y1={size} x2={size} y2="0" stroke="currentColor" />
          <line x1={-size} y1={size} x2="0" y2="0" stroke="currentColor" />
          <line x1={size} y1={size} x2={size * 2} y2="0" stroke="currentColor" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
