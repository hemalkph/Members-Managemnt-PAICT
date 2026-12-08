"use client";

import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/animate-ui/components/radix/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/animate-ui/components/radix/drawer";
import { useMediaQuery } from "@/lib/hooks/use-media-query";

/** A step-by-step task: a centred glass dialog from 768 px up, a tall drawer on phones. */
export function StepSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Read out for screen readers. */
  description: string;
  children: ReactNode;
  /** Width of the dialog, for example "sm:max-w-3xl" (default sm:max-w-md). */
  className?: string;
}) {
  const wide = useMediaQuery("(min-width: 768px)");
  if (wide) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className={className ?? "sm:max-w-md"}>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{description}</DialogDescription>
          {children}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="h-[92dvh]">
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <DrawerTitle className="py-3 text-base font-medium">{title}</DrawerTitle>
          <DrawerDescription className="sr-only">{description}</DrawerDescription>
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
