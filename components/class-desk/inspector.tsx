"use client";

import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { XIcon } from "lucide-react";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/animate-ui/components/radix/drawer";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

export const INSPECTOR_WIDE = "(min-width: 1280px)";

/**
 * The details of one row: a glass panel beside the list on wide screens, a bottom drawer on phones.
 * Moving to another row swaps only what is inside (keyed by contentKey), so the panel stays put.
 */
export function Inspector({
  open,
  onOpenChange,
  title,
  description,
  footer,
  contentKey,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Actions pinned to the bottom, on glass. */
  footer?: ReactNode;
  /** Changes when a different row is shown, to crossfade the content. */
  contentKey?: string;
  children: ReactNode;
  className?: string;
}) {
  const wide = useMediaQuery(INSPECTOR_WIDE);

  if (wide) {
    return (
      <AnimatePresence initial={false}>
        {open && (
          <motion.aside
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            // No exit: the list takes the full width as soon as this closes, so a fading panel would drop under it.
            transition={tween("sheet")}
            className={cn(
              "glass-panel sticky top-20 flex max-h-[calc(100dvh-6rem)] flex-col overflow-hidden rounded-2xl border",
              className,
            )}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={contentKey}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={tween("quick")}
                className="flex min-h-0 flex-1 flex-col"
              >
                <div className="flex items-start gap-3 border-b px-5 py-4">
                  <div className="grid min-w-0 flex-1 gap-1">
                    <h2 className="text-base leading-snug font-medium">{title}</h2>
                    {description && <div className="text-muted-foreground text-sm">{description}</div>}
                  </div>
                  <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={() => onOpenChange(false)}>
                    <XIcon />
                  </Button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
              </motion.div>
            </AnimatePresence>
            {footer && <div className="glass-bar border-t px-5 py-3">{footer}</div>}
          </motion.aside>
        )}
      </AnimatePresence>
    );
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className={className}>
        <DrawerHeader>
          <DrawerTitle>{title}</DrawerTitle>
          {description ? (
            <DrawerDescription asChild>
              <div>{description}</div>
            </DrawerDescription>
          ) : (
            <DrawerDescription className="sr-only">Details</DrawerDescription>
          )}
        </DrawerHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        {footer && (
          <div className="glass-bar border-t px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>
        )}
      </DrawerContent>
    </Drawer>
  );
}
