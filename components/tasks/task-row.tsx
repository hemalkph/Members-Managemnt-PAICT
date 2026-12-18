"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  CheckCircle2Icon,
  CheckIcon,
  ChevronDownIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileIcon,
  FilePlus2Icon,
  FileStackIcon,
  HourglassIcon,
  ListTodoIcon,
  Loader2Icon,
  MessageCircleIcon,
  MessageSquareWarningIcon,
  MoreHorizontalIcon,
  PencilIcon,
  RotateCcwIcon,
  Trash2Icon,
  Undo2Icon,
  XCircleIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Stamp } from "@/components/fx/stamp";
import { PaperRouteLine } from "@/components/papers/paper-route";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { deleteTaskAction, sendTaskBackAction, setTaskStatusAction } from "@/lib/actions/tasks";
import { getSiteUrl } from "@/lib/core/env";
import { formatBytes, formatDate } from "@/lib/core/format";
import { waitsForLabel } from "@/lib/tasks/dependencies";
import type { TaskView } from "@/lib/tasks/queries";
import { taskWhatsAppText, whatsAppLink } from "@/lib/tasks/whatsapp";
import { cn } from "@/lib/utils";
import { TaskDiscussion } from "./discussion";
import { TaskDetails } from "./task-details";
import { TaskFilesButton } from "./task-files";
import { TASK_COLOR_SWATCHES, TaskTypeIcon } from "./task-type-icon";
import { IssueList, RaiseBlocker } from "./work-issues";
import { RelatedGuides } from "@/components/guides/related-guides";

/**
 * One task as a full-width row that opens in place.
 * - Collapsed: icon, title, flags, type or paper route, assignee (admin), due, status and quick actions.
 * - Expanded: details, the fix note, description and instructions, custom fields, and files.
 */
export function TaskRow({
  task,
  mode,
  onEdit,
  whatsapp,
  readOnly = false,
  defaultOpen = false,
  nextHint = null,
}: {
  task: TaskView;
  mode: "member" | "admin";
  onEdit?: (task: TaskView) => void;
  readOnly?: boolean;
  whatsapp?: string | null;
  defaultOpen?: boolean;
  /** Shown in the toast after this task is marked done, e.g. "Next: Type set RFP 07". */
  nextHint?: string | null;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(defaultOpen);
  const [pending, startTransition] = useTransition();
  const [sendBack, setSendBack] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [note, setNote] = useState("");
  const [stamped, setStamped] = useState(false);

  const setStatus = (status: "open" | "done" | "cancelled") =>
    startTransition(async () => {
      const result = await setTaskStatusAction({ id: task.id, status });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (status === "done") {
        // Let the stamp land on the row, then it glides into Done.
        setStamped(true);
        toast.success(result.message, nextHint ? { description: nextHint } : undefined);
        setTimeout(() => router.refresh(), 850);
        return;
      }
      toast.success(result.message);
      router.refresh();
    });

  const remove = () =>
    startTransition(async () => {
      const result = await deleteTaskAction({ id: task.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setConfirmDelete(false);
      toast.success(result.message);
      router.refresh();
    });

  const submitSendBack = () =>
    startTransition(async () => {
      const result = await sendTaskBackAction({ id: task.id, note });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      setSendBack(false);
      setNote("");
      router.refresh();
    });

  const paper = Boolean(task.paperId);
  const cut = paper ? task.title.indexOf(": ") : -1;
  const stageLabel = paper && cut > 0 ? task.title.slice(0, cut) : null;
  const heading = cut > 0 ? task.title.slice(cut + 2) : task.title;
  const kindLabel = paper ? (stageLabel ? `Paper · ${stageLabel}` : "Paper stage") : (task.typeName ?? "General task");

  const isOpen = task.status === "open";
  const isWaiting = task.status === "waiting";
  const isDone = task.status === "done";
  const isCancelled = task.status === "cancelled";
  const finished = isDone || isCancelled;
  const sentBack = isOpen && Boolean(task.fixNote);
  const blocked = !finished && task.issues.some((i) => i.kind === "blocker" && i.state !== "resolved");
  const waitsFor = !paper && isWaiting ? waitsForLabel(task.waitsFor) : null;
  const fixedAgain = isDone && Boolean(task.sentBackAt);

  const incoming = mode === "member" ? "brief" : "work";
  const newFilesCount = task.files.filter((f) => f.kind === incoming && !f.seen).length;
  const firstName = task.assigneeName.split(" ")[0];
  const waHref = whatsapp ? whatsAppLink(whatsapp, taskWhatsAppText(task, getSiteUrl())) : null;

  const status = (() => {
    if (isCancelled) return { label: "Cancelled", dot: "bg-foreground/30", text: "bg-muted text-muted-foreground" };
    if (isDone) {
      if (fixedAgain)
        return { label: "Check fix", dot: "bg-amber-500", text: "bg-amber-500/12 text-amber-800 dark:text-amber-300" };
      return { label: "Done", dot: "bg-emerald-500", text: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300" };
    }
    if (isWaiting) return { label: "Up next", dot: "bg-foreground/25", text: "bg-muted text-muted-foreground" };
    if (task.overdue)
      return { label: "Overdue", dot: "bg-destructive animate-pulse", text: "bg-destructive/10 text-destructive" };
    if (sentBack) return { label: "Needs fix", dot: "bg-destructive", text: "bg-destructive/10 text-destructive" };
    if (task.dueSoon)
      return { label: "Due soon", dot: "bg-amber-500", text: "bg-amber-500/12 text-amber-800 dark:text-amber-300" };
    return { label: "Open", dot: "bg-primary", text: "bg-primary/10 text-primary" };
  })();

  return (
    <>
      <Collapsible open={expanded} onOpenChange={setExpanded}>
        <div
          className={cn(
            "bg-card text-card-foreground group relative overflow-hidden rounded-2xl border shadow-xs transition-[transform,box-shadow,border-color] duration-200",
            "hover:border-primary/30 hover:shadow-[0_8px_24px_-12px_rgb(8_56_168/0.35)] hover:-translate-y-0.5",
            expanded && "border-primary/30 shadow-[0_8px_24px_-12px_rgb(8_56_168/0.35)]",
            isOpen && task.overdue && "ring-destructive/25 ring-1",
            isCancelled && "text-muted-foreground",
          )}
        >
          {stamped && (
            <div className="bg-card/70 absolute inset-0 z-10 grid place-items-center backdrop-blur-[1.5px]">
              <Stamp sub={heading.length > 28 ? undefined : heading} />
            </div>
          )}
          <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="focus-visible:ring-ring/50 flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-lg text-left outline-none focus-visible:ring-2"
            >
              {paper ? (
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0888F8] to-[#0838A8] text-white shadow-sm">
                  <FileStackIcon className="size-[18px]" />
                </span>
              ) : task.typeName ? (
                <TaskTypeIcon
                  icon={task.typeIcon}
                  color={task.typeColor}
                  size={18}
                  className="size-10 shrink-0 rounded-xl"
                />
              ) : (
                <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl">
                  <ListTodoIcon className="size-[18px]" />
                </span>
              )}

              <div className="min-w-0 flex-1 space-y-1">
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span
                    className={cn(
                      "text-[15px] leading-5 font-semibold break-words",
                      isCancelled && "line-through decoration-1",
                    )}
                  >
                    {heading}
                  </span>
                  {task.priority === "high" && !finished && (
                    <span className="rounded-full bg-orange-500/12 px-2 py-0.5 text-xs font-medium text-orange-700 dark:text-orange-300">
                      High priority
                    </span>
                  )}
                  {sentBack && (
                    <span className="bg-destructive/10 text-destructive rounded-full px-2 py-0.5 text-xs font-medium">
                      Sent back
                    </span>
                  )}
                  {blocked && (
                    <span className="rounded-full bg-amber-500/12 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                      Blocked
                    </span>
                  )}
                  {newFilesCount > 0 && (
                    <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-xs font-medium tabular-nums">
                      {newFilesCount} new file{newFilesCount === 1 ? "" : "s"}
                    </span>
                  )}
                </p>

                <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  {paper && task.paperRoute ? (
                    <PaperRouteLine stops={task.paperRoute} mine={task.paperStage} />
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      {task.typeName && (
                        <span
                          aria-hidden
                          className={cn("size-1.5 rounded-full", TASK_COLOR_SWATCHES[task.typeColor])}
                        />
                      )}
                      {kindLabel}
                    </span>
                  )}
                  {mode === "admin" && (
                    <span className="text-foreground max-w-[160px] truncate">{task.assigneeName}</span>
                  )}
                  {task.roleName && <span>{task.roleName}</span>}
                  {isDone && task.completedLabel ? (
                    <span>Done {task.completedLabel}</span>
                  ) : task.dueLabel ? (
                    <span
                      className={cn(
                        "tabular-nums",
                        task.overdue && isOpen && "text-destructive",
                        task.dueSoon && isOpen && !task.overdue && "text-amber-700 dark:text-warning",
                      )}
                    >
                      {task.dueLabel}
                    </span>
                  ) : null}
                  {task.examLabel && <span className="max-w-[180px] truncate">{task.examLabel}</span>}
                  {task.centreName && <span className="hidden md:inline">{task.centreName}</span>}
                  {task.quantity && <span className="hidden tabular-nums md:inline">Qty {task.quantity}</span>}
                  {!paper && task.files.length > 0 && newFilesCount === 0 && (
                    <span className="hidden tabular-nums sm:inline">
                      {task.files.length} file{task.files.length === 1 ? "" : "s"}
                    </span>
                  )}
                  {task.workCount > 0 && <span className="hidden tabular-nums lg:inline">{task.workCount} logged</span>}
                </div>
              </div>
            </button>

            <div className="flex shrink-0 items-center justify-between gap-3 pl-13 sm:justify-end sm:pl-0">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap",
                  status.text,
                )}
              >
                <span aria-hidden className={cn("size-1.5 rounded-full", status.dot)} />
                {status.label}
              </span>

              {/* Action Buttons Row */}
              <div className="flex items-center gap-0.5">
                {/* ADMIN ACTIONS */}
                {mode === "admin" && !readOnly && (
                  <>
                    {/* Paper stage: direct Open Paper button */}
                    {paper ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            asChild
                            size="icon-sm"
                            variant="ghost"
                            className="text-muted-foreground hover:text-foreground"
                            aria-label={`Open paper for ${heading}`}
                          >
                            <Link href={`/papers/${task.paperId}`}>
                              <ExternalLinkIcon className="size-4" />
                            </Link>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Open paper</TooltipContent>
                      </Tooltip>
                    ) : (
                      <>
                        {/* OPEN: Mark Done */}
                        {isOpen && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                disabled={pending}
                                onClick={() => setStatus("done")}
                                aria-label={`Mark ${heading} done`}
                                className="text-muted-foreground hover:text-foreground"
                              >
                                {pending ? (
                                  <Loader2Icon className="size-4 animate-spin" />
                                ) : (
                                  <CheckCircle2Icon className="size-4" />
                                )}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Mark done</TooltipContent>
                          </Tooltip>
                        )}

                        {/* DONE: Send back to fix + Reopen */}
                        {isDone && (
                          <>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  disabled={pending}
                                  onClick={() => setSendBack(true)}
                                  aria-label={`Send ${heading} back to fix`}
                                  className="text-muted-foreground hover:text-foreground"
                                >
                                  <Undo2Icon className="size-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Send back to fix</TooltipContent>
                            </Tooltip>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  disabled={pending}
                                  onClick={() => setStatus("open")}
                                  aria-label={`Reopen ${heading}`}
                                  className="text-muted-foreground hover:text-foreground"
                                >
                                  <RotateCcwIcon className="size-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Reopen task</TooltipContent>
                            </Tooltip>
                          </>
                        )}

                        {/* CANCELLED: Restore / Reopen */}
                        {isCancelled && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                disabled={pending}
                                onClick={() => setStatus("open")}
                                aria-label={`Restore ${heading} to open`}
                                className="text-muted-foreground hover:text-foreground"
                              >
                                {pending ? (
                                  <Loader2Icon className="size-4 animate-spin" />
                                ) : (
                                  <RotateCcwIcon className="size-4" />
                                )}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Restore to Open</TooltipContent>
                          </Tooltip>
                        )}
                      </>
                    )}

                    {/* WhatsApp / Remind button on Open tasks */}
                    {isOpen && waHref && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            asChild
                            size="icon-sm"
                            variant="ghost"
                            className={task.overdue ? "text-foreground" : "text-muted-foreground hover:text-foreground"}
                            aria-label={`${task.overdue ? "Remind" : "WhatsApp"} ${firstName}`}
                          >
                            <a href={waHref} target="_blank" rel="noreferrer">
                              <MessageCircleIcon className="size-4" />
                            </a>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {task.overdue ? `Remind ${firstName} on WhatsApp` : `WhatsApp ${firstName}`}
                        </TooltipContent>
                      </Tooltip>
                    )}

                    {/* Files circular icon button */}
                    {!paper && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="inline-flex">
                            <TaskFilesButton task={task} mode="admin" readOnly={readOnly} variant="icon" />
                          </span>
                        </TooltipTrigger>
                        <TooltipContent>
                          {task.files.length > 0
                            ? `Files (${task.files.length}${newFilesCount > 0 ? ` · ${newFilesCount} new` : ""})`
                            : "Add files"}
                        </TooltipContent>
                      </Tooltip>
                    )}

                    {/* Edit button (non-paper) */}
                    {!paper && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            disabled={pending}
                            onClick={() => onEdit?.(task)}
                            aria-label={`Edit ${heading}`}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <PencilIcon className="size-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Edit task</TooltipContent>
                      </Tooltip>
                    )}

                    {/* Overflow menu for Cancel / Delete (non-paper) */}
                    {!paper && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            disabled={pending}
                            aria-label={`More actions for ${heading}`}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <MoreHorizontalIcon className="size-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          <DropdownMenuItem onSelect={() => onEdit?.(task)}>
                            <PencilIcon /> Edit details
                          </DropdownMenuItem>
                          {isOpen && (
                            <DropdownMenuItem onSelect={() => setStatus("done")}>
                              <CheckIcon /> Mark done
                            </DropdownMenuItem>
                          )}
                          {isDone && (
                            <DropdownMenuItem onSelect={() => setSendBack(true)}>
                              <Undo2Icon /> Send back to fix
                            </DropdownMenuItem>
                          )}
                          {finished ? (
                            <DropdownMenuItem onSelect={() => setStatus("open")}>
                              <RotateCcwIcon /> Restore to Open
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem onSelect={() => setStatus("cancelled")}>
                              <XCircleIcon /> Cancel task
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
                            <Trash2Icon /> Delete permanently
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </>
                )}

                {/* ADMIN READ-ONLY */}
                {mode === "admin" && readOnly && (
                  <>
                    {paper && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button asChild size="icon-sm" variant="ghost" aria-label={`Open paper for ${heading}`}>
                            <Link href={`/papers/${task.paperId}`}>
                              <ExternalLinkIcon className="size-4" />
                            </Link>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Open paper</TooltipContent>
                      </Tooltip>
                    )}
                    {!paper && task.files.length > 0 && (
                      <TaskFilesButton task={task} mode="admin" readOnly variant="icon" />
                    )}
                  </>
                )}

                {/* MEMBER ACTIONS */}
                {mode === "member" && (
                  <>
                    {!paper && <TaskFilesButton task={task} mode="member" variant="icon" />}
                    {paper && (isOpen || isDone) && (
                      <Button
                        asChild
                        size="sm"
                        variant={isOpen ? "default" : "outline"}
                        className="h-8 rounded-full px-3 text-xs"
                      >
                        <Link href={`/papers/${task.paperId}`}>
                          <FileStackIcon className="size-3.5" /> {isOpen ? "Open paper" : "Paper"}
                        </Link>
                      </Button>
                    )}
                    {!paper && isOpen && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            asChild
                            size="icon-sm"
                            variant="ghost"
                            className="text-muted-foreground hover:text-foreground"
                            aria-label={`Log work for ${heading}`}
                          >
                            <Link href={`/work/new?task=${task.id}`}>
                              <FilePlus2Icon className="size-4" />
                            </Link>
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Log work</TooltipContent>
                      </Tooltip>
                    )}
                    {isOpen && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            size="sm"
                            disabled={pending || stamped}
                            onClick={() => setStatus("done")}
                            className="h-8 rounded-full bg-emerald-600 px-3 text-xs text-white shadow-sm hover:bg-emerald-700 active:scale-95 dark:bg-emerald-500 dark:text-emerald-950 dark:hover:bg-emerald-400"
                          >
                            {pending ? (
                              <Loader2Icon className="size-3.5 animate-spin" />
                            ) : (
                              <CheckIcon className="size-3.5" />
                            )}
                            Done
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Mark task done</TooltipContent>
                      </Tooltip>
                    )}
                    {isDone && !paper && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            disabled={pending}
                            onClick={() => setStatus("open")}
                            aria-label={`Undo completion for ${heading}`}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <RotateCcwIcon className="size-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Move back to To do</TooltipContent>
                      </Tooltip>
                    )}
                  </>
                )}

                {/* Expand / Collapse Chevron (exact Image 2 trigger) */}
                <CollapsibleTrigger asChild>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={expanded ? `Collapse details for ${heading}` : `Expand details for ${heading}`}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <ChevronDownIcon
                      className={cn("size-4 transition-transform duration-200", expanded && "rotate-180")}
                    />
                  </Button>
                </CollapsibleTrigger>
              </div>
            </div>
          </div>

          {/* Expandable Inline Drawer (Image 2 pattern) */}
          <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden border-t">
            <div className="bg-muted/25 space-y-5 px-4 py-4 sm:pl-[68px]">
              {/* Fix Note Banner */}
              {sentBack && (
                <div className="bg-muted/50 flex gap-3 rounded-lg p-3 text-sm">
                  <MessageSquareWarningIcon className="text-destructive mt-0.5 size-4 shrink-0" />
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-medium">
                      {mode === "member" ? "Please fix this and send it again" : "Sent back — waiting for fix"}
                    </p>
                    <p className="text-muted-foreground break-words whitespace-pre-line">{task.fixNote}</p>
                    {mode === "member" && !paper && (
                      <p className="text-muted-foreground pt-1 text-xs">
                        Remove the old file in Files, upload the updated one, then click Done.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Waiting paper stage hint */}
              {isWaiting && (paper || waitsFor) && (
                <div className="text-muted-foreground flex items-center gap-2 text-xs">
                  <HourglassIcon className="size-3.5 shrink-0" />
                  <span>
                    {paper
                      ? "Starts automatically once the previous stage of this paper is completed."
                      : `${waitsFor}. It opens by itself once they're done.`}
                  </span>
                </div>
              )}

              {/* Clean Uppercase Label / Value Metadata Grid (Image 2 style) */}
              <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
                <MetaCell label="Assigned to" value={task.assigneeName} />
                {task.roleName && <MetaCell label="Role" value={task.roleName} />}
                <MetaCell
                  label="Due date"
                  value={
                    task.dueDate
                      ? `${formatDate(task.dueDate)}${task.dueLabel ? ` (${task.dueLabel})` : ""}`
                      : "No due date"
                  }
                  tone={task.overdue && isOpen ? "destructive" : task.dueSoon && isOpen ? "warning" : undefined}
                />
                {task.examLabel && <MetaCell label="Exam" value={task.examLabel} />}
                {task.centreName && <MetaCell label="Centre" value={task.centreName} />}
                {task.quantity && <MetaCell label="Quantity" value={String(task.quantity)} />}
                {task.workCount > 0 && (
                  <MetaCell
                    label="Work logged"
                    value={`${task.workCount} submission${task.workCount === 1 ? "" : "s"}`}
                  />
                )}
                {task.createdByName && <MetaCell label="Assigned by" value={task.createdByName} />}
                {task.createdAtLabel && <MetaCell label="Assigned on" value={task.createdAtLabel} />}
                {task.completedLabel && <MetaCell label="Completed on" value={task.completedLabel} />}
              </div>

              {/* Description & Type Instructions */}
              {(task.description || (task.typeInstructions && !finished)) && (
                <>
                  <Separator />
                  <div className="grid gap-3 md:grid-cols-2">
                    {task.description && (
                      <div className="space-y-1">
                        <p className="text-muted-foreground text-xs">Notes</p>
                        <p className="text-foreground/90 text-sm leading-relaxed break-words whitespace-pre-line">
                          {task.description}
                        </p>
                      </div>
                    )}
                    {task.typeInstructions && !finished && (
                      <div className="space-y-1">
                        <p className="text-muted-foreground text-xs">Standard instructions</p>
                        <p className="text-muted-foreground text-sm leading-relaxed break-words whitespace-pre-line">
                          {task.typeInstructions}
                        </p>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Custom Task Type Fields (TaskDetails) */}
              {task.details.length > 0 && (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <p className="text-muted-foreground text-xs">Task details</p>
                    <TaskDetails details={task.details} files={task.files} />
                  </div>
                </>
              )}

              {/* Blockers, then the conversation (ordinary tasks; stage tasks talk on the paper). */}
              {task.issues.length > 0 && (
                <>
                  <Separator />
                  <IssueList issues={task.issues} canManage={mode === "admin" && !readOnly} />
                </>
              )}
              {!paper && (
                <>
                  <Separator />
                  <TaskDiscussion taskId={task.id} />
                </>
              )}

              {/* Inline Files Preview + Contextual Footer Actions */}
              {(!paper && task.files.length > 0) ||
              (!paper && !readOnly) ||
              (mode === "admin" && isOpen && waHref) ||
              paper ||
              (mode === "member" && isOpen) ? (
                <>
                  <Separator />
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    {/* Quick file preview chips */}
                    <div className="flex flex-wrap items-center gap-2">
                      {!paper &&
                        task.files.slice(0, 3).map((f) => {
                          const isNewFile = f.kind === incoming && !f.seen;
                          return (
                            <a
                              key={f.id}
                              href={`/tasks/files/${f.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className={cn(
                                "bg-background hover:bg-muted/60 inline-flex max-w-[240px] items-center gap-2 rounded-lg border px-2.5 py-1 text-xs transition-colors",
                                isNewFile && "border-primary/40",
                              )}
                            >
                              <FileIcon className="text-muted-foreground size-3.5 shrink-0" />
                              <span className="truncate font-medium">{f.fileName}</span>
                              <span className="text-muted-foreground shrink-0 text-[10px]">
                                {formatBytes(f.sizeBytes)}
                              </span>
                              {isNewFile && <span className="text-primary shrink-0">New</span>}
                              <DownloadIcon className="text-muted-foreground size-3 shrink-0" />
                            </a>
                          );
                        })}
                      {!paper && task.files.length > 3 && (
                        <span className="text-muted-foreground text-xs">+{task.files.length - 3} more</span>
                      )}
                      {!paper && <TaskFilesButton task={task} mode={mode} readOnly={readOnly} variant="pill" />}
                    </div>

                    {/* Right Footer Quick Buttons */}
                    <div className="flex flex-wrap items-center gap-2">
                      {paper && (
                        <Button asChild size="sm" variant="outline" className="h-8 text-xs">
                          <Link href={`/papers/${task.paperId}`}>
                            <FileStackIcon className="size-3.5" /> Open paper
                          </Link>
                        </Button>
                      )}
                      {mode === "admin" && isOpen && waHref && (
                        <Button asChild size="sm" variant="outline" className="h-8 text-xs">
                          <a href={waHref} target="_blank" rel="noreferrer">
                            <MessageCircleIcon className="size-3.5" />
                            {task.overdue ? `Remind ${firstName}` : `WhatsApp ${firstName}`}
                          </a>
                        </Button>
                      )}
                      {mode === "member" && !paper && (isOpen || isWaiting) && !blocked && (
                        <RaiseBlocker target="task" id={task.id} />
                      )}
                      {mode === "member" && !paper && (isOpen || isWaiting || blocked) && (
                        <RelatedGuides roleId={task.roleId} />
                      )}
                      {mode === "member" && !paper && isOpen && (
                        <Button asChild size="sm" variant="outline" className="h-8 text-xs">
                          <Link href={`/work/new?task=${task.id}`}>
                            <FilePlus2Icon className="size-3.5" /> Log work
                          </Link>
                        </Button>
                      )}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </CollapsibleContent>
        </div>
      </Collapsible>

      {/* Send back to fix dialog (Admin) */}
      {mode === "admin" && (
        <Dialog open={sendBack} onOpenChange={setSendBack}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Send back to fix</DialogTitle>
              <DialogDescription>
                {firstName} gets a notification with your note. The task opens again until they fix it and mark it done.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor={`fix-${task.id}`}>What needs fixing?</Label>
              <Textarea
                id={`fix-${task.id}`}
                rows={4}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Wrong image size. Please upload a 1080 × 1080 version."
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setSendBack(false)}>
                Cancel
              </Button>
              <Button variant="destructive" disabled={pending || !note.trim()} onClick={submitSendBack}>
                {pending ? <Loader2Icon className="animate-spin" /> : <Undo2Icon />} Send back
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Delete confirmation AlertDialog (Admin) */}
      {mode === "admin" && !readOnly && (
        <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this task?</AlertDialogTitle>
              <AlertDialogDescription>
                <span className="text-foreground font-medium">{heading}</span> and its attached files will be
                permanently removed. If you might need it later, cancel the task instead.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>Keep task</AlertDialogCancel>
              <AlertDialogAction variant="destructive" disabled={pending} onClick={remove}>
                {pending ? <Loader2Icon className="animate-spin" /> : <Trash2Icon />} Delete task
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}

function MetaCell({ label, value, tone }: { label: string; value: string; tone?: "destructive" | "warning" }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p
        className={cn(
          "truncate text-sm",
          tone === "destructive" && "text-destructive",
          tone === "warning" && "text-amber-700 dark:text-warning",
        )}
        title={value}
      >
        {value}
      </p>
    </div>
  );
}
