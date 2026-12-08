"use client";

import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRightIcon, CheckIcon } from "lucide-react";
import { NumberTick } from "@/components/class-desk/number-tick";
import { visibleTodos, type TodoItem } from "@/lib/class-desk/todos";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * What to do next on this page, at most three plain lines. A line with an action is a link or button;
 * without one (read-only users) it is text. The count in a line ticks when it changes, and a finished
 * line folds away.
 */
export function TodoStrip({
  items,
  doneText,
  className,
}: {
  items: TodoItem[];
  /** Shown when nothing is left to do; without it an empty strip renders nothing. */
  doneText?: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const open = visibleTodos(items);
  if (open.length === 0 && !doneText) return null;

  return (
    <div className={cn("grid content-start gap-1", className)}>
      <p className="text-muted-foreground px-3 text-sm">To do</p>
      <ul className="grid gap-0.5" aria-label="To do">
        <AnimatePresence initial={false} mode="popLayout">
          {open.map((item) => (
            <motion.li
              key={item.key}
              layout={!reduce}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={tween("move")}
            >
              <TodoLine item={item} />
            </motion.li>
          ))}
          {open.length === 0 && doneText && (
            <motion.li
              key="done"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={tween("move")}
              className="text-muted-foreground flex items-center gap-2 px-3 py-2 text-sm"
            >
              <CheckIcon className="text-success size-4" aria-hidden />
              {doneText}
            </motion.li>
          )}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function TodoLine({ item }: { item: TodoItem }) {
  const body = <TodoText text={item.text} count={item.count} />;
  const row = "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm";

  if (!item.action) return <span className={row}>{body}</span>;

  const interactive = cn(
    row,
    "hover:bg-muted focus-visible:ring-ring/50 transition-colors duration-200 ease-(--ease-desk) outline-none focus-visible:ring-[3px]",
  );
  const arrow = <ArrowRightIcon className="text-muted-foreground ml-auto size-4 shrink-0" aria-hidden />;

  if ("href" in item.action) {
    return (
      <Link href={item.action.href} className={interactive}>
        {body}
        {arrow}
      </Link>
    );
  }
  return (
    <button type="button" onClick={item.action.onSelect} className={interactive}>
      {body}
      {arrow}
    </button>
  );
}

/** The text with its count swapped for a ticking number ("Count today's paid for [2] classes"). */
function TodoText({ text, count }: { text: string; count: number }) {
  const at = text.search(new RegExp(`\\b${count}\\b`));
  if (at < 0) return <span>{text}</span>;
  const digits = String(count).length;
  return (
    <span>
      {text.slice(0, at)}
      <NumberTick value={count} className="font-mono font-medium" />
      {text.slice(at + digits)}
    </span>
  );
}
