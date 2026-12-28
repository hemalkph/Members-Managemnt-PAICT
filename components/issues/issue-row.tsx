"use client";

import { motion } from "motion/react";
import { formatDay } from "@/lib/core/format";
import { daysWaiting, isLate, isLater, waited, waitShare, whatIsWrong } from "@/lib/issues/rules";
import { KIND, type Issue } from "@/lib/issues/types";
import { tween } from "@/lib/motion";
import type { Here } from "./api";
import { Face, Mark, Press } from "./ui";

/** One student waiting. The colour runs further along the row the longer they have waited. */
export function IssueRow({
  issue,
  today,
  open,
  here,
  onOpen,
  onTake,
  onDrag,
}: {
  issue: Issue;
  today: string;
  open: boolean;
  /** Teammates who have this issue open now. */
  here: Here[];
  onOpen: () => void;
  onTake?: () => void;
  /** Set where the row can be dragged to someone else: true while it moves. */
  onDrag?: (moving: boolean) => void;
}) {
  const days = daysWaiting(issue, today);
  const wrong = whatIsWrong(issue);
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 32 }}
      transition={tween("move")}
    >
      <div
        className="si-row"
        data-kind={issue.kind}
        data-late={isLate(issue, today) || undefined}
        data-on={open || undefined}
        draggable={Boolean(onDrag)}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", issue.student_name);
          onDrag?.(true);
        }}
        onDragEnd={() => onDrag?.(false)}
      >
      <span aria-hidden className="si-fill" style={{ transform: `scaleX(${Math.max(0.02, waitShare(days)).toFixed(3)})` }} />
      <button type="button" className="si-row-open" onClick={onOpen} aria-current={open || undefined}>
        <Mark kind={issue.kind} />
        <span className="si-row-main">
          <b>{issue.student_name}</b>
          <span>{wrong ? (issue.tutes.length ? `Missing ${wrong}` : wrong) : KIND[issue.kind].label}</span>
        </span>
        <span className="si-row-wait">
          <b>{waited(days)}</b>
          <span>{isLater(issue, today) ? `Back ${formatDay(issue.later_until)}` : (issue.exam_year ?? "")}</span>
        </span>
      </button>
      {here.length > 0 && (
        <span className="si-here" title={`${here.map((p) => p.name).join(", ")} ${here.length > 1 ? "are" : "is"} looking at this`}>
          {here.map((p) => (
            <Face key={p.id} name={p.name} />
          ))}
        </span>
      )}
      {onTake && (
        <Press className="si-take" onClick={onTake} aria-label={`Take ${issue.student_name}`}>
          Take it
        </Press>
      )}
      </div>
    </motion.li>
  );
}
