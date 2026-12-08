"use client";

import type * as React from "react";
import { Drawer as Parts, type ContentProps, type DialogProps } from "@animate-ui/react/primitives/radix-ui/drawer";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * Animate UI's drawer on our glass: a sheet from the bottom that can be dragged down to close.
 * Used on phones for the inspector, count mode and the send queue.
 */
function Drawer(props: DialogProps) {
  return <Parts.Root direction="bottom" {...props} />;
}

const DrawerTrigger = Parts.Trigger;
const DrawerClose = Parts.Close;

function DrawerContent({ className, children, ...props }: ContentProps) {
  return (
    <Parts.Portal>
      <Parts.Overlay
        transition={tween("sheet")}
        exitTransition={tween("quick")}
        className="fixed inset-0 z-50 bg-black/40"
      />
      <Parts.Content
        transition={tween("sheet")}
        exitTransition={tween("move")}
        className={cn(
          "glass-panel fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-2xl border-t outline-hidden",
          className,
        )}
        {...props}
      >
        <Parts.Handle className="bg-muted-foreground/30 mx-auto mt-2 mb-1 h-1.5 w-10 shrink-0 rounded-full" />
        {children}
      </Parts.Content>
    </Parts.Portal>
  );
}

function DrawerHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("grid gap-1 px-5 pt-2 pb-3", className)} {...props} />;
}

function DrawerTitle({ className, ...props }: React.ComponentProps<typeof Parts.Title>) {
  return <Parts.Title className={cn("text-base leading-snug font-medium", className)} {...props} />;
}

function DrawerDescription({ className, ...props }: React.ComponentProps<typeof Parts.Description>) {
  return <Parts.Description className={cn("text-muted-foreground text-sm", className)} {...props} />;
}

export { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger };
