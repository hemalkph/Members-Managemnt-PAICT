"use client";

import {
  Anchor,
  Close,
  Content,
  Portal,
  Root,
  Trigger,
  type PopoverContentProps,
} from "@animate-ui/react/primitives/radix-ui/popover";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Animate UI's popover on our glass: it fades in and rises a little, and eases out. */
const Popover = Root;
const PopoverTrigger = Trigger;
const PopoverAnchor = Anchor;
const PopoverClose = Close;

function PopoverContent({ className, align = "center", sideOffset = 6, ...props }: PopoverContentProps) {
  return (
    <Portal>
      <Content
        align={align}
        sideOffset={sideOffset}
        transition={tween("move")}
        exitTransition={tween("quick")}
        className={cn(
          "glass-panel text-popover-foreground z-50 w-72 rounded-xl border p-3 shadow-md outline-hidden",
          className,
        )}
        {...props}
      />
    </Portal>
  );
}

export { Popover, PopoverAnchor, PopoverClose, PopoverContent, PopoverTrigger };
