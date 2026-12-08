"use client";

import type * as React from "react";
import { XIcon } from "lucide-react";
import {
  Close,
  Content,
  Description,
  Overlay,
  Portal,
  Root,
  Title,
  Trigger,
  type DialogContentProps,
} from "@animate-ui/react/primitives/radix-ui/dialog";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * Animate UI's dialog on our glass. It tips in softly and eases out, never springs.
 * Centred with inset and auto margins, because Animate UI animates the transform.
 */
const Dialog = Root;
const DialogTrigger = Trigger;
const DialogClose = Close;

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogContentProps & { showCloseButton?: boolean }) {
  return (
    <Portal>
      <Overlay
        transition={tween("sheet")}
        exitTransition={tween("quick")}
        className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]"
      />
      <Content
        from="bottom"
        transition={tween("sheet")}
        exitTransition={tween("quick")}
        className={cn(
          "glass-panel fixed inset-0 z-50 m-auto grid h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto rounded-2xl border p-5 shadow-lg",
          className,
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <Close
            className="ring-offset-background focus-visible:ring-ring absolute top-4 right-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-hidden"
            aria-label="Close"
          >
            <XIcon className="size-4" />
          </Close>
        )}
      </Content>
    </Portal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("grid gap-1.5 pr-6", className)} {...props} />;
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />;
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof Title>) {
  return <Title className={cn("text-lg leading-snug font-medium", className)} {...props} />;
}

function DialogDescription({ className, ...props }: React.ComponentProps<typeof Description>) {
  return <Description className={cn("text-muted-foreground text-sm", className)} {...props} />;
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
};
