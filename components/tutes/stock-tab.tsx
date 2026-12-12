"use client";

import { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  BookCopyIcon,
  ChevronDownIcon,
  ClipboardCheckIcon,
  EllipsisVerticalIcon,
  HandIcon,
  PackageCheckIcon,
  PlusIcon,
  PrinterIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { Inspector } from "@/components/class-desk/inspector";
import { GlassTabBar } from "@/components/class-desk/glass-tab-bar";
import { TodoStrip } from "@/components/class-desk/todo-strip";
import { SlidingTabs } from "@/components/fx/sliding-tabs";
import { EmptyState } from "@/components/empty-state";
import { BOOKLET_KIND_META, BookletEmblem, SupplyGauge, VERDICT_TEXT_CLASS } from "@/components/tutes/booklet-emblem";
import type { DialogState, StockFilter } from "@/components/tutes/shared";
import { BinTag } from "@/components/tutes/rack/bin-tag";
import { EmptyRackArt } from "@/components/tutes/rack/empty-rack-art";
import { RackView } from "@/components/tutes/rack/rack-view";
import { TuteInspector } from "@/components/tutes/tute-inspector";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";
import { monthLabel } from "@/lib/core/month";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import { inferTuteKind, leftThisMonth, shelfVerdict } from "@/lib/tutes/helpers";
import { SHELF_GROUPS, inShelfGroup, shelfGroupCounts } from "@/lib/tutes/desk";
import {
  RACK_DENSITY_COOKIE,
  RACK_GROUP_COOKIE,
  STOCK_VIEW_COOKIE,
  bayPrimaryAction,
  nextRackFocus,
  rackKeyIgnored,
  prefCookie,
  rackShelves,
  shelfGrid,
  type RackDensity,
  type RackGroupBy,
  type RackKey,
  type RackPlace,
  type StockView,
} from "@/lib/tutes/rack";
import type { TodoItem } from "@/lib/class-desk/todos";
import type { TuteMove, TutePrintJob } from "@/lib/tutes/queries";
import { cn } from "@/lib/utils";

export function StockTab({
  rows,
  moves,
  coverUrls,
  todos,
  filter,
  onFilterChange,
  openJobsByTute,
  reserved,
  month,
  nextMonth,
  canEdit,
  pending,
  uploadingCoverId,
  onCount,
  onUploadCover,
  onRemoveCover,
  onOpenDialog,
  onOpenReceive,
  onOpenHistory,
  onDelete,
  view,
  onViewChange,
  groupBy,
  onGroupChange,
  density,
  onDensityChange,
  rackPlaces,
  onSavePlace,
  onQuickCount,
}: {
  rows: TuteStockRow[];
  moves: TuteMove[];
  coverUrls: Record<string, string | null>;
  /** The page's to-do lines, shown next to the shelf. */
  todos: TodoItem[];
  filter: StockFilter;
  onFilterChange: (next: StockFilter) => void;
  openJobsByTute: Map<string, TutePrintJob[]>;
  reserved: Record<string, number>;
  month: string;
  nextMonth: string;
  canEdit: boolean;
  pending: boolean;
  uploadingCoverId: string | null;
  /** Opens count mode at this booklet. */
  onCount: (tuteId: string) => void;
  onUploadCover: (tuteId: string, file: File) => void;
  onRemoveCover: (tuteId: string) => void;
  onOpenDialog: (state: DialogState) => void;
  onOpenReceive: (tuteId: string) => void;
  onOpenHistory: (tuteId: string) => void;
  onDelete: (row: TuteStockRow) => void;
  /** The view, rack grouping and size, remembered in cookies read on the server so the first paint matches. */
  view: StockView;
  onViewChange: (next: StockView) => void;
  groupBy: RackGroupBy;
  onGroupChange: (next: RackGroupBy) => void;
  density: RackDensity;
  onDensityChange: (next: RackDensity) => void;
  /** Store-room places by tute id; the "Shelf places" grouping shows once any is set. */
  rackPlaces: Record<string, RackPlace>;
  onSavePlace: (tuteId: string, place: RackPlace | null) => Promise<boolean>;
  onQuickCount: (tuteId: string, counted: number) => Promise<boolean>;
}) {
  const [search, setSearch] = useState("");
  // Typing stays instant; the list or rack catches up a frame later.
  const query = useDeferredValue(search);
  const [selectedId, setSelectedId] = useState<string | null>(() => rows[0]?.tute_id ?? null);
  const [bayActive, setBayActive] = useState(false);
  const [quickCountOpen, setQuickCountOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [unscheduledOpen, setUnscheduledOpen] = useState(false);
  const [, startTransition] = useTransition();
  const hasPlaces = Object.keys(rackPlaces).length > 0;
  // A remembered "Shelf places" falls back to Status once no booklet has a place.
  const rackGroup: RackGroupBy = groupBy === "place" && !hasPlaces ? "status" : groupBy;

  const changeView = (next: StockView) => {
    document.cookie = prefCookie(STOCK_VIEW_COOKIE, next);
    startTransition(() => onViewChange(next));
  };
  const changeGroup = (next: RackGroupBy) => {
    document.cookie = prefCookie(RACK_GROUP_COOKIE, next);
    startTransition(() => onGroupChange(next));
  };
  const changeDensity = (next: RackDensity) => {
    document.cookie = prefCookie(RACK_DENSITY_COOKIE, next);
    startTransition(() => onDensityChange(next));
  };

  // The wide Inspector sticks below the glass toolbar, whose height changes as it wraps.
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbarHeight, setToolbarHeight] = useState(0);
  const hasRows = rows.length > 0;
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setToolbarHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasRows]);

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== "all" && !inShelfGroup(r, filter)) return false;
      if (q && !r.name.toLowerCase().includes(q) && !r.code.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, query, filter]);

  const hasFilters = query.trim() !== "" || filter !== "all";

  // Urgency shelves, shared with the rack: problems and uncounted shelves first, not scheduled last.
  const groups = useMemo(() => rackShelves(visibleRows, "status"), [visibleRows]);
  const rack = useMemo(
    () => (view === "rack" ? rackShelves(visibleRows, rackGroup, rackPlaces) : null),
    [view, visibleRows, rackGroup, rackPlaces],
  );
  const unscheduledRows = groups.storage;
  const collapseUnscheduled = !hasFilters && groups.shelves.length > 0 && unscheduledRows.length > 0;
  const showUnscheduled = !collapseUnscheduled || unscheduledOpen;

  // Booklet ids shelf by shelf, in the order they show, for the arrow keys.
  const grid = useMemo(() => {
    const shown = rack ?? groups;
    return shelfGrid(shown.shelves, shown.storage, showUnscheduled);
  }, [rack, groups, showUnscheduled]);
  const orderedIds = useMemo(() => grid.flat(), [grid]);

  // Resolve active inspected booklet safely even after filter changes or deletions.
  const activeRow = useMemo(() => {
    if (selectedId) {
      const exact = visibleRows.find((r) => r.tute_id === selectedId) ?? rows.find((r) => r.tute_id === selectedId);
      if (exact) return exact;
    }
    return visibleRows[0] ?? rows[0] ?? null;
  }, [selectedId, visibleRows, rows]);

  // Arrow keys move between booklets: ↑ ↓ in the list; along and between shelves on the rack.
  // Pressing C opens inline quick count on the rack; Escape clears the active bay selection.
  useEffect(() => {
    const onRack = view === "rack";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (onRack && e.key === "Escape" && (bayActive || inspectorOpen)) {
        if (rackKeyIgnored(e)) return;
        setQuickCountOpen(false);
        setBayActive(false);
        setInspectorOpen(false);
        return;
      }
      if (onRack && canEdit && (e.key === "c" || e.key === "C") && activeRow) {
        if (rackKeyIgnored(e)) return;
        e.preventDefault();
        setSelectedId(activeRow.tute_id);
        setBayActive(true);
        setQuickCountOpen(true);
        return;
      }
      if (orderedIds.length < 2) return;
      const vertical = e.key === "ArrowDown" || e.key === "ArrowUp";
      const sideways = e.key === "ArrowLeft" || e.key === "ArrowRight";
      if (!vertical && !(onRack && sideways)) return;
      if (rackKeyIgnored(e)) return;
      const current = activeRow?.tute_id ?? null;
      let next: string | null;
      if (onRack) {
        next = nextRackFocus(grid, current, e.key as RackKey);
      } else {
        const i = current ? orderedIds.indexOf(current) : -1;
        next =
          e.key === "ArrowDown"
            ? orderedIds[i < orderedIds.length - 1 ? i + 1 : 0]
            : orderedIds[i > 0 ? i - 1 : orderedIds.length - 1];
      }
      if (!next) return;
      e.preventDefault();
      setSelectedId(next);
      setQuickCountOpen(false);
      if (onRack) {
        const id = next;
        requestAnimationFrame(() => {
          const el = document.querySelector<HTMLElement>(`[data-bay="${CSS.escape(id)}"]`);
          el?.focus({ preventScroll: true });
          el?.scrollIntoView({ block: "nearest", inline: "nearest" });
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [orderedIds, grid, activeRow, view, canEdit, bayActive, inspectorOpen]);

  // Stable, so a memoised rack bay only re-renders when its own booklet changes.
  const handleSelectRow = useCallback((row: TuteStockRow) => {
    setSelectedId(row.tute_id);
    setBayActive(true);
    setInspectorOpen(true);
  }, []);

  const renderGroup = (title: string, dotClass: string, items: TuteStockRow[]) => (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <span className={cn("size-2 rounded-full", dotClass)} />
          <h3 className="text-sm font-medium">{title}</h3>
          <span className="text-muted-foreground text-xs tabular-nums">{items.length}</span>
        </div>
      </div>
      <div className="bg-card overflow-hidden rounded-xl border">
        {/* Column headings (wide screens), same widths as ShelfRow. */}
        <div className="text-muted-foreground hidden items-center gap-4 border-b px-4 py-1.5 text-xs @xl:flex">
          <div className="flex flex-1 items-center gap-3">
            <span className="flex-1">Tute</span>
            <span className="w-24">Code</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="w-[180px] text-right">Stock</span>
            {canEdit && <span className="w-[162px]" />}
          </div>
        </div>
        {items.map((r) => (
          <ShelfRow
            key={r.tute_id}
            row={r}
            coverUrl={coverUrls[r.tute_id] ?? null}
            selected={activeRow?.tute_id === r.tute_id}
            held={reserved[r.tute_id] ?? 0}
            hasOpenJob={(openJobsByTute.get(r.tute_id) ?? []).length > 0}
            canEdit={canEdit}
            pending={pending}
            onSelect={() => handleSelectRow(r)}
            onReceive={() => onOpenReceive(r.tute_id)}
            onGive={() => onOpenDialog({ kind: "issue", row: r })}
            onCount={() => onCount(r.tute_id)}
            onCountWithNote={() => onOpenDialog({ kind: "count", row: r })}
            onNewJob={() => onOpenDialog({ kind: "job", row: r })}
            onDamaged={() => onOpenDialog({ kind: "damaged", row: r })}
            onEdit={() => onOpenDialog({ kind: "tute", row: r })}
            onHistory={() => onOpenHistory(r.tute_id)}
            onDelete={() => onDelete(r)}
          />
        ))}
      </div>
    </section>
  );

  const counts = shelfGroupCounts(rows);
  const storageLabel = (
    <>
      Not scheduled for {monthLabel(month, "short")} or {monthLabel(nextMonth, "short")} ({unscheduledRows.length})
    </>
  );

  return (
    <div className="space-y-4" style={{ "--stock-toolbar-h": `${toolbarHeight}px` } as React.CSSProperties}>
      {rows.length > 0 && (
        <>
          <TodoStrip
            items={todos}
            doneText="Every booklet is counted and covered"
            className="bg-card rounded-xl border py-3"
          />

          {/* The desk's glass toolbar: stays under the app header while the list or rack scrolls. */}
          <div
            ref={toolbarRef}
            className="glass-bar sticky top-14 z-10 flex flex-wrap items-center gap-2 rounded-2xl border px-2 py-2 sm:px-3"
          >
            <div className="max-w-full overflow-x-auto">
              <SlidingTabs
                aria-label="Show booklets"
                value={filter}
                tabs={[
                  { key: "all", label: "All", onSelect: () => onFilterChange("all") },
                  ...SHELF_GROUPS.map((g) => ({
                    key: g.key,
                    label: g.label,
                    count: counts[g.key],
                    onSelect: () => onFilterChange(g.key),
                  })),
                ]}
              />
            </div>
            <InputGroup className="h-9 min-w-52 flex-1 sm:max-w-xs">
              <InputGroupAddon align="inline-start">
                <SearchIcon className="size-4" />
              </InputGroupAddon>
              <InputGroupInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search"
                aria-label="Search tutes by title or code"
              />
              {search && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={() => setSearch("")}>
                    <XIcon />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {view === "rack" && (
                <GlassTabBar
                  aria-label="Group shelves"
                  size="sm"
                  value={rackGroup}
                  onValueChange={changeGroup}
                  options={[
                    { value: "status", label: "Status" },
                    { value: "type", label: "Type" },
                    { value: "class", label: "Class" },
                    ...(hasPlaces ? [{ value: "place" as const, label: "Shelf places" }] : []),
                  ]}
                />
              )}
              <GlassTabBar
                aria-label="View"
                size="sm"
                value={view}
                onValueChange={changeView}
                options={[
                  { value: "list", label: "List" },
                  { value: "rack", label: "Rack" },
                ]}
              />
            </div>
          </div>
        </>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={BookCopyIcon}
          art={<EmptyRackArt />}
          title="No tutes in this batch yet"
          description="Add the batch's tutes here with their opening stock, then schedule them for each class and month."
          action={
            canEdit ? (
              <Button onClick={() => onOpenDialog({ kind: "tute", row: null })}>
                <PlusIcon /> New tute
              </Button>
            ) : undefined
          }
        />
      ) : visibleRows.length === 0 ? (
        <EmptyState
          icon={SearchIcon}
          title="No matching tutes"
          description="Try another name or clear the active filter."
          action={
            hasFilters ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSearch("");
                  onFilterChange("all");
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div
          className={cn(
            "grid grid-cols-1 gap-5",
            inspectorOpen && activeRow && "xl:grid-cols-[minmax(0,1fr)_380px] xl:items-start",
          )}
        >
          <div className="@container min-w-0 space-y-5">
            {rack ? (
              <RackView
                shelves={rack.shelves}
                storage={rack.storage}
                held={reserved}
                coverUrls={coverUrls}
                selectedId={bayActive || inspectorOpen ? (activeRow?.tute_id ?? null) : null}
                activeRow={activeRow}
                inspectorOpen={inspectorOpen}
                quickCountOpen={quickCountOpen}
                onQuickCountOpenChange={setQuickCountOpen}
                hasOpenJob={activeRow ? (openJobsByTute.get(activeRow.tute_id) ?? []).length > 0 : false}
                groupBy={rackGroup}
                density={density}
                onDensityChange={changeDensity}
                canEdit={canEdit}
                rackPlaces={rackPlaces}
                collapseStorage={collapseUnscheduled}
                storageOpen={unscheduledOpen}
                onStorageOpenChange={setUnscheduledOpen}
                onSelect={handleSelectRow}
                onClearSelection={() => {
                  setQuickCountOpen(false);
                  setBayActive(false);
                  setInspectorOpen(false);
                }}
                onToggleInspector={() => setInspectorOpen((v) => !v)}
                onQuickCount={onQuickCount}
                onGive={(r) => onOpenDialog({ kind: "issue", row: r })}
                onReceive={onOpenReceive}
                onOrder={(r) => onOpenDialog({ kind: "job", row: r })}
                onSavePlace={onSavePlace}
                storageLabel={storageLabel}
              />
            ) : (
              <>
                {groups.shelves.map((s) => (
                  <Fragment key={s.key}>{renderGroup(s.title, s.dotClass ?? "bg-border", s.rows)}</Fragment>
                ))}

                {unscheduledRows.length > 0 &&
                  (collapseUnscheduled ? (
                    <Collapsible open={unscheduledOpen} onOpenChange={setUnscheduledOpen} className="space-y-2.5">
                      <CollapsibleTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-muted-foreground hover:text-foreground h-9 w-full justify-between border border-dashed px-3 text-xs"
                        >
                          <span>{storageLabel}</span>
                          <ChevronDownIcon
                            className={cn("size-4 transition-transform", unscheduledOpen && "rotate-180")}
                          />
                        </Button>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        {renderGroup("Not scheduled", "bg-border", unscheduledRows)}
                      </CollapsibleContent>
                    </Collapsible>
                  ) : (
                    renderGroup("Not scheduled", "bg-border", unscheduledRows)
                  ))}
              </>
            )}

            <p className="text-muted-foreground px-1 text-xs">
              Click a booklet to see its classes and history.{" "}
              {view === "rack" ? (
                <>
                  <Kbd>↑</Kbd> <Kbd>↓</Kbd> <Kbd>←</Kbd> <Kbd>→</Kbd> move along the rack
                  {canEdit && (
                    <>
                      {" · "}
                      <Kbd>C</Kbd> quick count
                    </>
                  )}
                </>
              ) : (
                <>
                  <Kbd>↑</Kbd> <Kbd>↓</Kbd> step through the shelf.
                </>
              )}
            </p>
          </div>

          {activeRow && (
            <Inspector
              open={inspectorOpen}
              onOpenChange={setInspectorOpen}
              title={activeRow.name}
              contentKey={activeRow.tute_id}
              className="xl:top-[calc(3.5rem+var(--stock-toolbar-h)+0.75rem)] xl:max-h-[calc(100dvh-var(--stock-toolbar-h)-4.75rem)]"
            >
              <TuteInspector
                row={activeRow}
                moves={moves}
                openJobs={openJobsByTute.get(activeRow.tute_id) ?? []}
                held={reserved[activeRow.tute_id] ?? 0}
                coverUrl={coverUrls[activeRow.tute_id] ?? null}
                month={month}
                nextMonth={nextMonth}
                canEdit={canEdit}
                pending={pending}
                uploadingCover={uploadingCoverId === activeRow.tute_id}
                onCount={onCount}
                onUploadCover={onUploadCover}
                onRemoveCover={onRemoveCover}
                onOpenDialog={onOpenDialog}
                onOpenReceive={onOpenReceive}
                onOpenHistory={onOpenHistory}
                onDelete={onDelete}
                place={rackPlaces[activeRow.tute_id] ?? null}
                onSavePlace={onSavePlace}
              />
            </Inspector>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Single Printroom Shelf Row — size-aware via parent `@container`, showing the
 * Booklet Spine Emblem, 10-block Physical Stack Gauge + plain verdict, and
 * either an inline shelf count input (for uncounted tutes) or one calm action.
 */
function ShelfRow({
  row,
  coverUrl,
  selected,
  held,
  hasOpenJob,
  canEdit,
  onSelect,
  onReceive,
  onGive,
  onCount,
  onCountWithNote,
  onNewJob,
  onDamaged,
  onEdit,
  onHistory,
  onDelete,
}: {
  row: TuteStockRow;
  coverUrl: string | null;
  selected: boolean;
  held: number;
  hasOpenJob: boolean;
  canEdit: boolean;
  pending: boolean;
  onSelect: () => void;
  onReceive: () => void;
  onGive: () => void;
  onCount: () => void;
  onCountWithNote: () => void;
  onNewJob: () => void;
  onDamaged: () => void;
  onEdit: () => void;
  onHistory: () => void;
  onDelete: () => void;
}) {
  const left = leftThisMonth(row);
  const verdict = shelfVerdict(row);
  const counted = row.status !== "not_counted";
  const kind = inferTuteKind(row.name, row.code);
  const kindMeta = BOOKLET_KIND_META[kind];

  const mainAction = bayPrimaryAction(row, hasOpenJob);

  return (
    <div
      data-selected={selected || undefined}
      onClick={onSelect}
      className={cn(
        "group relative flex cursor-pointer flex-col gap-3 border-b px-4 py-4 transition-colors last:border-b-0",
        "@xl:flex-row @xl:items-center @xl:justify-between",
        selected ? "bg-primary/[0.07]" : "hover:bg-muted/45",
      )}
    >
      {/* Left: Booklet Emblem + Title + Quiet Specs */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <BookletEmblem name={row.name} code={row.code} coverUrl={coverUrl} paperReady={row.paper_ready} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{row.name}</p>
          <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
            {row.code && <span className="font-mono @xl:hidden">{row.code} ·</span>}
            <span>{kindMeta.label}</span>
            {row.pages && <span className="tabular-nums">· {row.pages}p</span>}
            {held > 0 && <span className="tabular-nums">· {held} held for post</span>}
            {row.in_print > 0 && (
              <span className="text-primary font-medium tabular-nums">· +{row.in_print} at press</span>
            )}
            {row.need_next > 0 && <span className="tabular-nums">· Next: {row.need_next}</span>}
          </div>
        </div>
        {/* Code column (wide screens; on phones the code leads the line above). */}
        <span className="text-muted-foreground hidden w-24 shrink-0 truncate font-mono text-xs @xl:block" title="Code">
          {row.code}
        </span>
      </div>

      {/* Right: Physical Stack Supply Gauge + Action */}
      <div
        className="flex flex-wrap items-center justify-between gap-4 @xl:shrink-0 @xl:justify-end"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-w-[138px] flex-col items-start gap-1.5 @xl:w-[180px] @xl:items-end">
          <span className={cn("text-xs font-medium tabular-nums", VERDICT_TEXT_CLASS[verdict.tone])}>
            {verdict.label}
          </span>
          <div className="flex items-center gap-2">
            {/* The code has its own column (and leads the subtitle on phones), so the tag carries the count alone. */}
            <BinTag code="" count={counted ? row.on_hand : null} tone={verdict.tone} />
            {row.need_this > 0 && <span className="text-muted-foreground text-xs tabular-nums">/ {left}</span>}
          </div>
          {counted && <SupplyGauge row={row} />}
        </div>

        {canEdit && (
          <div className="flex items-center justify-end gap-1 @xl:w-[162px]">
            {mainAction === "order" && (
              <Button size="sm" variant="outline" onClick={onNewJob} className="h-8 px-2.5 text-xs">
                <PrinterIcon className="size-3.5" />
                Order{row.print_now > 0 ? ` ${row.print_now}` : ""}
              </Button>
            )}

            {mainAction === "receive" && (
              <Button size="sm" className="h-8 px-2.5 text-xs" onClick={onReceive}>
                <PackageCheckIcon className="size-3.5" /> Receive
              </Button>
            )}

            {mainAction === "give" && (
              <Button size="sm" variant="outline" className="h-8 px-2.5 text-xs" onClick={onGive}>
                <HandIcon className="size-3.5" /> Give out
              </Button>
            )}

            {mainAction === "count" && (
              <Button size="sm" variant="outline" className="h-8 px-2.5 text-xs" onClick={onCount}>
                <ClipboardCheckIcon className="size-3.5" /> Count shelf
              </Button>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon-sm" variant="ghost" className="size-8 shrink-0" aria-label={`More for ${row.name}`}>
                  <EllipsisVerticalIcon className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={onSelect}>Inspect booklet</DropdownMenuItem>
                {mainAction !== "give" && <DropdownMenuItem onSelect={onGive}>Give out to class</DropdownMenuItem>}
                <DropdownMenuItem onSelect={onCountWithNote}>Count with note</DropdownMenuItem>
                {hasOpenJob && mainAction !== "receive" && (
                  <DropdownMenuItem onSelect={onReceive}>Received printed copies</DropdownMenuItem>
                )}
                {mainAction !== "order" && <DropdownMenuItem onSelect={onNewJob}>New print job</DropdownMenuItem>}
                <DropdownMenuItem onSelect={onDamaged}>Mark damaged</DropdownMenuItem>
                <DropdownMenuItem onSelect={onHistory}>View history</DropdownMenuItem>
                <DropdownMenuItem onSelect={onEdit}>Edit tute</DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                  Delete tute
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
    </div>
  );
}
