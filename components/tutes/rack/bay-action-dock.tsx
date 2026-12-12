"use client";

import { ClipboardCheckIcon, HandIcon, PackageCheckIcon, PanelRightIcon, PrinterIcon, XIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { BinTag } from "@/components/tutes/rack/bin-tag";
import { QuickCountPopover } from "@/components/tutes/rack/quick-count-popover";
import { Button } from "@/components/ui/button";
import { tween } from "@/lib/motion";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import { shelfVerdict } from "@/lib/tutes/helpers";
import { bayPrimaryAction } from "@/lib/tutes/rack";

/**
 * Quiet glass action strip for the active rack bay: puts the next daily action (give out, count, receive,
 * or order) right on the rack without clipping inside a horizontally scrolling shelf.
 */
export function BayActionDock({
  row,
  hasOpenJob,
  canEdit,
  inspectorOpen,
  quickCountOpen,
  onQuickCountOpenChange,
  onQuickCount,
  onGive,
  onReceive,
  onOrder,
  onToggleInspector,
  onClear,
}: {
  row: TuteStockRow;
  hasOpenJob: boolean;
  canEdit: boolean;
  inspectorOpen: boolean;
  quickCountOpen?: boolean;
  onQuickCountOpenChange?: (open: boolean) => void;
  onQuickCount: (tuteId: string, counted: number) => Promise<boolean>;
  onGive: () => void;
  onReceive: () => void;
  onOrder: () => void;
  onToggleInspector: () => void;
  onClear: () => void;
}) {
  const reduce = useReducedMotion();
  const verdict = shelfVerdict(row);
  const counted = row.status !== "not_counted";
  const primary = bayPrimaryAction(row, hasOpenJob);

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? undefined : { opacity: 0, y: -6 }}
      transition={tween("quick")}
      className="glass-bar flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2"
      aria-label={`Quick actions for ${row.name}`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <BinTag code={row.code} count={counted ? row.on_hand : null} tone={verdict.tone} />
        <span className="truncate text-xs font-medium">{row.name}</span>
        <span className="text-muted-foreground hidden text-xs sm:inline">{verdict.label}</span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {canEdit && primary === "give" && (
          <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={onGive}>
            <HandIcon className="size-3.5" /> Give out
          </Button>
        )}
        {canEdit && primary === "receive" && (
          <Button size="sm" className="h-7 px-2.5 text-xs" onClick={onReceive}>
            <PackageCheckIcon className="size-3.5" /> Receive
          </Button>
        )}
        {canEdit && primary === "order" && (
          <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={onOrder}>
            <PrinterIcon className="size-3.5" /> Order{row.print_now > 0 ? ` ${row.print_now}` : ""}
          </Button>
        )}
        {canEdit && (
          <QuickCountPopover
            row={row}
            onSave={onQuickCount}
            open={quickCountOpen}
            onOpenChange={onQuickCountOpenChange}
          >
            <Button size="sm" variant={primary === "count" ? "default" : "outline"} className="h-7 px-2.5 text-xs">
              <ClipboardCheckIcon className="size-3.5" /> Quick count
            </Button>
          </QuickCountPopover>
        )}
        <Button size="sm" variant="ghost" className="h-7 px-2.5 text-xs" onClick={onToggleInspector}>
          <PanelRightIcon className="size-3.5" /> {inspectorOpen ? "Hide details" : "Details"}
        </Button>
        <Button size="icon-sm" variant="ghost" className="size-7" aria-label="Clear selection" onClick={onClear}>
          <XIcon className="size-3.5" />
        </Button>
      </div>
    </motion.div>
  );
}
