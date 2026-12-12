"use client";

import { useState, type ReactNode } from "react";
import { ChevronDownIcon, GripVerticalIcon, PlusIcon } from "lucide-react";
import { AnimatePresence, LayoutGroup } from "motion/react";
import { TooltipProvider } from "@/components/animate-ui/components/radix/tooltip";
import { GlassTabBar } from "@/components/class-desk/glass-tab-bar";
import { BayActionDock } from "@/components/tutes/rack/bay-action-dock";
import { RackShelf } from "@/components/tutes/rack/rack-shelf";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import type { TuteStockRow } from "@/lib/supabase/database.types";
import {
  nextShelfSlot,
  shelfNameFromKey,
  type RackDensity,
  type RackGroupBy,
  type RackPlace,
  type RackShelfData,
} from "@/lib/tutes/rack";
import { cn } from "@/lib/utils";

/**
 * The 3D store-room rack: aisle jumper pills, active-bay quick-action dock, slotted steel uprights,
 * studio-lit Nano Banana shelves, and drag-and-drop shelf placement in "Shelf places" mode.
 */
export function RackView({
  shelves,
  storage,
  held,
  coverUrls,
  selectedId,
  activeRow,
  inspectorOpen,
  quickCountOpen,
  onQuickCountOpenChange,
  hasOpenJob,
  groupBy,
  density,
  onDensityChange,
  canEdit,
  rackPlaces,
  collapseStorage,
  storageOpen,
  onStorageOpenChange,
  onSelect,
  onClearSelection,
  onToggleInspector,
  onQuickCount,
  onGive,
  onReceive,
  onOrder,
  onSavePlace,
  storageLabel,
}: {
  shelves: RackShelfData[];
  storage: TuteStockRow[];
  held: Record<string, number>;
  coverUrls: Record<string, string | null>;
  selectedId: string | null;
  activeRow: TuteStockRow | null;
  inspectorOpen: boolean;
  quickCountOpen: boolean;
  onQuickCountOpenChange: (open: boolean) => void;
  hasOpenJob: boolean;
  groupBy: RackGroupBy;
  density: RackDensity;
  onDensityChange: (next: RackDensity) => void;
  canEdit: boolean;
  rackPlaces: Record<string, RackPlace>;
  collapseStorage: boolean;
  storageOpen: boolean;
  onStorageOpenChange: (open: boolean) => void;
  onSelect: (row: TuteStockRow) => void;
  onClearSelection: () => void;
  onToggleInspector: () => void;
  onQuickCount: (tuteId: string, counted: number) => Promise<boolean>;
  onGive: (row: TuteStockRow) => void;
  onReceive: (tuteId: string) => void;
  onOrder: (row: TuteStockRow) => void;
  onSavePlace: (tuteId: string, place: RackPlace | null) => Promise<boolean>;
  /** The dashed trigger's text for the collapsed storage shelf, same as the list's. */
  storageLabel: ReactNode;
}) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [newShelfOpen, setNewShelfOpen] = useState(false);
  const [newShelfName, setNewShelfName] = useState("");
  const [pendingDropId, setPendingDropId] = useState<string | null>(null);
  const [newShelfOver, setNewShelfOver] = useState(false);

  const showStorage = storage.length > 0 && (!collapseStorage || storageOpen);
  const total = shelves.reduce((n, s) => n + s.rows.length, 0) + (showStorage ? storage.length : 0);
  const starts = shelves.reduce<number[]>(
    (acc, _s, i) => [...acc, i === 0 ? 0 : acc[i - 1] + shelves[i - 1].rows.length],
    [],
  );
  const storageShelf: RackShelfData = { key: "storage", title: "Not scheduled", dotClass: "bg-border", rows: storage };
  const storageStart = shelves.reduce((n, s) => n + s.rows.length, 0);

  const canArrange = canEdit && groupBy === "place";

  const handleDropOnShelf = (draggedTuteId: string, shelfKey: string) => {
    const label = shelfNameFromKey(shelfKey);
    if (!label) {
      // Dropped onto "No shelf place yet" -> clear physical shelf place.
      if (shelfKey === "unplaced") void onSavePlace(draggedTuteId, null);
      return;
    }
    const targetShelf = shelves.find((s) => s.key === shelfKey);
    const nextSlot = nextShelfSlot(targetShelf?.rows ?? [], rackPlaces);
    void onSavePlace(draggedTuteId, { shelf: label, slot: nextSlot });
  };

  const handleDropOnBay = (draggedTuteId: string, targetTuteId: string, shelfKey: string) => {
    const label = shelfNameFromKey(shelfKey);
    if (!label) {
      if (shelfKey === "unplaced") void onSavePlace(draggedTuteId, null);
      return;
    }
    const targetShelf = shelves.find((s) => s.key === shelfKey);
    const idx = targetShelf ? targetShelf.rows.findIndex((r) => r.tute_id === targetTuteId) : -1;
    const targetSlot = rackPlaces[targetTuteId]?.slot ?? (idx >= 0 ? idx + 1 : 1);
    void onSavePlace(draggedTuteId, { shelf: label, slot: Math.max(1, Math.min(999, targetSlot)) });
  };

  const scrollToShelf = (key: string) => {
    document
      .getElementById(`rack-shelf-${encodeURIComponent(key)}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const shelfProps = {
    held,
    coverUrls,
    selectedId,
    total,
    density,
    canDrag: canArrange,
    onSelect,
    onDragStartBay: setDraggingId,
    onDragEndBay: () => setDraggingId(null),
    onDropOnShelf: canArrange ? handleDropOnShelf : undefined,
    onDropOnBay: canArrange ? handleDropOnBay : undefined,
  };

  return (
    <TooltipProvider delayDuration={250}>
      <div className="space-y-3">
        {/* Aisle jumper pills + Comfort/Compact density toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex max-w-full items-center gap-1.5 overflow-x-auto py-0.5" aria-label="Jump to shelf">
            {shelves.length > 1 &&
              shelves.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => scrollToShelf(s.key)}
                  className="bg-muted/60 hover:bg-muted text-muted-foreground hover:text-foreground inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors"
                >
                  {s.dotClass && <span className={cn("size-1.5 rounded-full", s.dotClass)} />}
                  <span>{s.title}</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-75">{s.rows.length}</span>
                </button>
              ))}
            {canArrange && (
              <span className="text-muted-foreground hidden items-center gap-1 pl-1 text-xs sm:inline-flex">
                <GripVerticalIcon className="size-3.5" /> Drag bays to arrange
              </span>
            )}
          </div>

          <GlassTabBar
            aria-label="Rack size"
            size="sm"
            value={density}
            onValueChange={onDensityChange}
            options={[
              { value: "comfort", label: "Comfort" },
              { value: "compact", label: "Compact" },
            ]}
          />
        </div>

        {/* Direct-on-rack quick actions for the selected bay */}
        <AnimatePresence initial={false}>
          {selectedId && activeRow && (
            <BayActionDock
              key={activeRow.tute_id}
              row={activeRow}
              hasOpenJob={hasOpenJob}
              canEdit={canEdit}
              inspectorOpen={inspectorOpen}
              quickCountOpen={quickCountOpen}
              onQuickCountOpenChange={onQuickCountOpenChange}
              onQuickCount={onQuickCount}
              onGive={() => onGive(activeRow)}
              onReceive={() => onReceive(activeRow.tute_id)}
              onOrder={() => onOrder(activeRow)}
              onToggleInspector={onToggleInspector}
              onClear={onClearSelection}
            />
          )}
        </AnimatePresence>

        {/* Connected steel cabinet frame: Nano Banana 3D slotted uprights hug the shelves with zero floating gutter. */}
        <div className="bg-card/40 border-foreground/8 relative overflow-hidden rounded-xl border px-4 py-4 shadow-xs dark:border-white/8">
          <div aria-hidden className="rack-post pointer-events-none absolute inset-y-0 left-0 z-20 w-4 overflow-hidden">
            <span
              className="block size-full bg-[length:100%_auto] bg-repeat-y dark:hidden"
              style={{ backgroundImage: 'url("/rack/post-light.webp")' }}
            />
            <span
              className="hidden size-full bg-[length:100%_auto] bg-repeat-y dark:block"
              style={{ backgroundImage: 'url("/rack/post-dark.webp")' }}
            />
          </div>
          <div
            aria-hidden
            className="rack-post pointer-events-none absolute inset-y-0 right-0 z-20 w-4 -scale-x-100 overflow-hidden"
          >
            <span
              className="block size-full bg-[length:100%_auto] bg-repeat-y dark:hidden"
              style={{ backgroundImage: 'url("/rack/post-light.webp")' }}
            />
            <span
              className="hidden size-full bg-[length:100%_auto] bg-repeat-y dark:block"
              style={{ backgroundImage: 'url("/rack/post-dark.webp")' }}
            />
          </div>
          <LayoutGroup>
            <div className="space-y-6">
              {shelves.map((s, i) => (
                <RackShelf key={s.key} shelf={s} startIndex={starts[i]} {...shelfProps} />
              ))}

              {/* Drop zone for creating a new physical shelf when arranging in "Shelf places" view */}
              {canArrange && (draggingId || newShelfOpen) && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setNewShelfOver(true);
                  }}
                  onDragLeave={() => setNewShelfOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setNewShelfOver(false);
                    const dragged = e.dataTransfer?.getData("text/plain");
                    if (dragged) {
                      setPendingDropId(dragged);
                      setNewShelfOpen(true);
                    }
                  }}
                  className={cn(
                    "mx-3 rounded-lg border border-dashed p-3 transition-colors",
                    newShelfOver ? "border-primary bg-primary/8" : "border-border bg-muted/30",
                  )}
                >
                  {newShelfOpen && pendingDropId ? (
                    <form
                      className="flex flex-wrap items-center gap-2"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const label = newShelfName.trim();
                        if (!label) return;
                        const ok = await onSavePlace(pendingDropId, { shelf: label, slot: 1 });
                        if (ok) {
                          setNewShelfOpen(false);
                          setNewShelfName("");
                          setPendingDropId(null);
                        }
                      }}
                    >
                      <span className="text-xs font-medium">New shelf name</span>
                      <Input
                        aria-label="New shelf name"
                        placeholder="e.g. C or Top"
                        maxLength={20}
                        value={newShelfName}
                        onChange={(e) => setNewShelfName(e.target.value)}
                        className="h-8 w-44"
                        autoFocus
                      />
                      <Button type="submit" size="sm" className="h-8 text-xs" disabled={!newShelfName.trim()}>
                        Place on shelf
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 text-xs"
                        onClick={() => {
                          setNewShelfOpen(false);
                          setPendingDropId(null);
                        }}
                      >
                        Cancel
                      </Button>
                    </form>
                  ) : (
                    <div className="text-muted-foreground flex items-center justify-center gap-2 text-xs">
                      <PlusIcon className="size-4" /> Drop here to place on a new shelf
                    </div>
                  )}
                </div>
              )}

              {storage.length > 0 &&
                (collapseStorage ? (
                  <Collapsible open={storageOpen} onOpenChange={onStorageOpenChange} className="space-y-3">
                    <div className="px-3">
                      <CollapsibleTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-muted-foreground hover:text-foreground h-9 w-full justify-between border border-dashed px-3 text-xs"
                        >
                          <span>{storageLabel}</span>
                          <ChevronDownIcon className={cn("size-4 transition-transform", storageOpen && "rotate-180")} />
                        </Button>
                      </CollapsibleTrigger>
                    </div>
                    <CollapsibleContent>
                      <RackShelf shelf={storageShelf} startIndex={storageStart} {...shelfProps} />
                    </CollapsibleContent>
                  </Collapsible>
                ) : (
                  <RackShelf shelf={storageShelf} startIndex={storageStart} {...shelfProps} />
                ))}
            </div>
          </LayoutGroup>
        </div>
      </div>
    </TooltipProvider>
  );
}
