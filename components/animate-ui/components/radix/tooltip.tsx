"use client";

// Animate UI tooltip (https://animate-ui.com/docs/components/radix/tooltip), MIT + Commons Clause,
// from the installed @animate-ui/react primitives, on our glass.

import {
  Content,
  Portal,
  Provider,
  Root,
  Trigger,
  type TooltipContentProps,
} from "@animate-ui/react/primitives/radix-ui/tooltip";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** A glass card that fades in and rises a little beside its trigger, and eases out. */
const TooltipProvider = Provider;
const Tooltip = Root;
const TooltipTrigger = Trigger;

function TooltipContent({ className, sideOffset = 8, ...props }: TooltipContentProps) {
  return (
    <Portal>
      <Content
        sideOffset={sideOffset}
        transition={tween("move")}
        exitTransition={tween("quick")}
        className={cn(
          "glass-panel text-popover-foreground z-50 max-w-64 rounded-xl border px-3 py-2 text-xs outline-hidden",
          className,
        )}
        {...props}
      />
    </Portal>
  );
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
