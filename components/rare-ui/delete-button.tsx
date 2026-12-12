"use client";

// Rare UI, Delete Button (https://rareui.com/components/delete-button).
// Copyright (c) 2026 Swami Malode. MIT with Commons Clause and attribution (https://rareui.com), credited in README.md.
// Permission is granted, free of charge, to use, copy, modify, merge, publish and distribute the Software as part of an
// application, website or product. Not to be sold, sublicensed or passed on as components. Provided "as is", without
// warranty of any kind. Full text: https://github.com/swamimalode07/rare-ui/blob/main/LICENSE
// Changed: it asks again in the same place, in words, and goes back by itself after 4 seconds.

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { tween } from "@/lib/motion";

export function DeleteButton({
  label,
  confirm,
  onConfirm,
  disabled,
}: {
  label: string;
  /** What the second press does, for example "Take off the exam". */
  confirm: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const t = setTimeout(() => setAsking(false), 4000);
    return () => clearTimeout(t);
  }, [asking]);

  return (
    <Button
      type="button"
      size="sm"
      variant={asking ? "destructive" : "ghost"}
      disabled={disabled}
      className={asking ? undefined : "text-muted-foreground"}
      onBlur={() => setAsking(false)}
      onClick={() => {
        if (asking) onConfirm();
        setAsking(!asking);
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={asking ? "ask" : "label"}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={tween("quick")}
        >
          {asking ? confirm : label}
        </motion.span>
      </AnimatePresence>
    </Button>
  );
}
