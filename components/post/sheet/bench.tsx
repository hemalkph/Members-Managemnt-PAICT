"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion, useDragControls } from "motion/react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { SOFT } from "@/components/paper/kit";
import "./sheet.css";

/** One job slides out and the next slides in. Keyboard and screen reader users land on the new one. */
export function Bench({ id, wide, children }: { id: string; wide: boolean; children: ReactNode }) {
  const region = useRef<HTMLDivElement>(null);
  const before = useRef(id);
  useEffect(() => {
    if (before.current === id) return;
    before.current = id;
    // Only when the pressed button went away with the old job.
    if (document.activeElement === document.body) region.current?.focus({ preventScroll: true });
  }, [id]);
  return (
    <div ref={region} tabIndex={-1} className="relative min-w-0 !outline-none">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={id}
          className="w-full"
          initial={{ opacity: 0, x: wide ? 40 : 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: wide ? -40 : -24, transition: { duration: 0.14 } }}
          transition={SOFT}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** The bench on a phone: it comes up from the bottom and a swipe on its handle sends it away. */
export function BenchTray({ open, title = "What to do now", onClose, children }: { open: boolean; title?: string; onClose: () => void; children: ReactNode }) {
  const drag = useDragControls();
  // Letting go after a pull also counts as a click on the handle.
  const pulled = useRef(false);
  return (
    // Not modal, so the Undo message above it can still be pressed.
    <DialogPrimitive.Root open={open} onOpenChange={(v) => !v && onClose()} modal={false}>
      <AnimatePresence>
        {open && (
          <DialogPrimitive.Portal forceMount>
            <motion.div className="ps-shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
            <DialogPrimitive.Content asChild forceMount aria-describedby={undefined} onInteractOutside={(e) => e.preventDefault()}>
              <motion.div
                className="ps-tray"
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ type: "spring", stiffness: 380, damping: 38 }}
                drag="y"
                dragListener={false}
                onDragStart={() => {
                  pulled.current = true;
                }}
                dragControls={drag}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.7 }}
                onDragEnd={(_, i) => (i.offset.y > 110 || i.velocity.y > 600) && onClose()}
              >
                <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
                <button
                  type="button"
                  className="ps-grab"
                  aria-label="Close"
                  onPointerDown={(e) => {
                    pulled.current = false;
                    drag.start(e);
                  }}
                  // detail is 0 when a keyboard pressed it.
                  onClick={(e) => (e.detail === 0 || !pulled.current) && onClose()}
                />
                <div className="ps-scroll">{children}</div>
              </motion.div>
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        )}
      </AnimatePresence>
    </DialogPrimitive.Root>
  );
}
