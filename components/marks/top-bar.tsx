"use client";

import { LockIcon } from "lucide-react";
import { SyncStatus } from "@/components/21st/sync-status";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { GlassTabBar } from "@/components/class-desk/glass-tab-bar";
import { MoreMenu } from "@/components/class-desk/more-menu";
import { shortPart } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import { PillSwitcher } from "@/components/rare-ui/pill-switcher";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import type { DeskView } from "@/lib/marks/prefs";
import type { DeskExam } from "@/lib/marks/queries";
import { entryOf } from "@/lib/marks/types";

export const VIEWS: { value: DeskView; label: string }[] = [
  { value: "mark", label: "Mark" },
  { value: "all", label: "Students" },
  { value: "results", label: "Results" },
  { value: "team", label: "Team" },
];
export type DeskDialog = "open" | "settings" | "lock" | "look" | "keys" | "share" | "add" | "import" | "export" | "remove" | "halls" | "online" | "scheme";

export function TopBar({
  desk,
  exams,
  view,
  onView,
  onExam,
  onDialog,
  online,
}: {
  desk: Desk;
  /** This person can check the exam's online sheets. */
  online: boolean;
  exams: DeskExam[];
  view: DeskView;
  onView: (view: DeskView) => void;
  onExam: (id: string) => void;
  onDialog: (dialog: DeskDialog) => void;
}) {
  const { config, rows, me, sending } = desk;
  const look = Object.keys(sending.box.clashes).length + Object.keys(sending.box.refused).length;
  const locked = config.state === "locked";
  const item = (dialog: DeskDialog, label: string) => <DropdownMenuItem onSelect={() => onDialog(dialog)}>{label}</DropdownMenuItem>;

  return (
    <header className="glass-bar sticky top-14 z-10 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border p-2">
      <PillSwitcher
        label="Exam"
        options={exams
          .filter((e) => e.state)
          .map((e) => ({ value: e.id, label: e.name, hint: e.state === "locked" ? "Locked" : (e.batch ?? undefined) }))}
        value={config.examId}
        onChange={onExam}
        className="h-11 md:h-9"
      />
      {locked && (
        <span className="text-muted-foreground inline-flex items-center gap-1.5 text-sm">
          <LockIcon className="size-4" strokeWidth={1.5} /> Locked
        </span>
      )}
      <dl className="order-last flex w-full gap-4 px-2 text-sm md:order-none md:w-auto md:px-0">
        {config.parts.map((p) => (
          <div key={p.id} className="flex items-baseline gap-1.5">
            <dt className="text-muted-foreground">{shortPart(p)}</dt>
            <dd className="font-mono tabular-nums">
              <SlidingNumber number={rows.filter((r) => entryOf(r, p.id).status !== "waiting").length} />
              <span className="text-muted-foreground"> / {rows.length}</span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="ml-auto flex items-center gap-2">
        <button
          type="button"
          onClick={() => onDialog("look")}
          className="hover:bg-accent focus-visible:ring-ring/50 h-11 rounded-full px-3 transition-colors outline-none focus-visible:ring-[3px] md:h-9"
        >
          <SyncStatus
            state={look || desk.elsewhere.length ? "look" : sending.problem ? "offline" : sending.unsent ? "saving" : "synced"}
            label={
              look || desk.elsewhere.length
                ? `${look + desk.elsewhere.length} to look at`
                : sending.problem
                  ? `${sending.unsent} not sent`
                  : sending.unsent
                    ? "Saving"
                    : "Saved"
            }
          />
        </button>
        <GlassTabBar aria-label="View" options={VIEWS} value={view} onValueChange={onView} className="hidden md:flex" />
        <MoreMenu>
          {desk.open && me.canEnter && item("add", "Add students")}
          {item("scheme", "Marking scheme")}
          {desk.open && online && item("online", "Online answers")}
          {me.operator && (
            <>
              {!locked && item("import", "Bring in an Excel file")}
              {item("share", "Share out papers")}
              {item("export", "Export marks")}
              {item("halls", "Markers and halls")}
              <DropdownMenuSeparator />
              {!locked && item("settings", "Full marks and grades")}
              {item("lock", locked ? "Unlock this exam" : "Lock this exam")}
              {item("open", "Open another exam")}
              {!locked && item("remove", "Remove from Marks desk")}
              <DropdownMenuSeparator />
            </>
          )}
          {item("keys", "Keyboard shortcuts")}
        </MoreMenu>
      </div>
    </header>
  );
}
