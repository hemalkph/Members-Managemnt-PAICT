// Pattern from Origin UI, input with an end add-on (https://originui.com, listed on 21st.dev), MIT.
// Rewritten on our Input Group: the full marks sit inside the box, and a wrong number marks it.

import type { ComponentProps } from "react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { cn } from "@/lib/utils";

export function SuffixNumberInput({
  suffix,
  groupClassName,
  className,
  ...props
}: ComponentProps<"input"> & { suffix?: string; groupClassName?: string }) {
  return (
    <InputGroup className={groupClassName}>
      <InputGroupInput
        type="text"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="next"
        // 16 px on phones, so iOS does not zoom in.
        className={cn("text-right font-mono text-base tabular-nums", className)}
        {...props}
      />
      {suffix && (
        <InputGroupAddon align="inline-end" className="font-mono font-normal tabular-nums" aria-hidden>
          {suffix}
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}
