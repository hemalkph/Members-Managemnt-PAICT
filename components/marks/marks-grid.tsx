"use client";

import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ScrollFade } from "@animate-ui/react/primitives/effects/scroll-fade";
import { SearchIcon, UserPlusIcon, UsersIcon } from "lucide-react";
import { SelectionDock } from "@/components/21st/selection-dock";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { EmptyState } from "@/components/empty-state";
import { SlidingTabs } from "@/components/fx/sliding-tabs";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { AssignDialog } from "@/components/marks/assign-dialog";
import type { Bulk } from "@/components/marks/bulk";
import { cellName, GRID_COLUMNS, GridRow, type RowHandlers } from "@/components/marks/grid-row";
import { centreOptions, hallChoices, plural, shortPart, type People } from "@/components/marks/parts";
import type { Desk } from "@/components/marks/use-desk";
import type { GridState } from "@/components/marks/workspace";
import { PillSwitcher } from "@/components/rare-ui/pill-switcher";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import type { Centre } from "@/lib/marks/details-queries";
import { filterRows, GRID_FILTERS, matchesFilter, type GridFilter } from "@/lib/marks/grid";
import { parsePaste, pasteTargets } from "@/lib/marks/paste";
import { entryOf, marksIn, type SheetRow, type TeamMember } from "@/lib/marks/types";
import { WINDOW_ROW_LIMIT } from "@/lib/motion";

const FILTERS = Object.keys(GRID_FILTERS) as GridFilter[];
type Paste = { start: number; ids: string[]; partId: string; values: (number | null)[]; bad: number[] };

export function MarksGrid({
  desk,
  bulk,
  team,
  people,
  centres,
  today,
  state,
  onState,
  onAdd,
  onOpen,
}: {
  desk: Desk;
  bulk: Bulk;
  team: TeamMember[];
  people: People;
  centres: Centre[];
  today: string;
  state: GridState;
  onState: (state: GridState) => void;
  onAdd: () => void;
  onOpen: (studentId: string) => void;
}) {
  const { config, rows, me } = desk;
  const phone = useMediaQuery("(max-width: 767px)");
  const q = useDeferredValue(state.q);
  const list = useRef<HTMLUListElement>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [takingOff, setTakingOff] = useState(false);
  const [giving, setGiving] = useState<string[] | null>(null);
  const [paste, setPaste] = useState<Paste | null>(null);

  // Who is in the list is worked out when the filter or the students change, not when a mark does. A row must
  // not jump away from under "Waiting" while its mark is typed.
  const key = `${state.filter}|${state.centreId}|${q}|${rows.length}`;
  const pick = () => filterRows(rows, { filter: state.filter, centreId: state.centreId, q, me: me.id, config }).map((r) => r.student.id);
  const [shown, setShown] = useState(() => ({ key, ids: pick() }));
  if (shown.key !== key) setShown({ key, ids: pick() });

  const byId = useMemo(() => new Map(rows.map((r) => [r.student.id, r])), [rows]);
  const visible = useMemo(() => shown.ids.flatMap((id) => byId.get(id) ?? []), [shown.ids, byId]);
  const chosen = visible.filter((r) => selected.has(r.student.id));
  const halls = useMemo(() => new Map(centres.map((c) => [c.id, c.name])), [centres]);
  const enterable = desk.open && me.canEnter;

  // Back from the slip: the list is where it was left.
  const lastId = state.lastId;
  useLayoutEffect(() => {
    if (lastId) list.current?.querySelector(`[data-row="${lastId}"]`)?.scrollIntoView({ block: "center" });
  }, [lastId]);

  const focusCell = (index: number, partId: string) => {
    const id = visible[index]?.student.id;
    list.current?.querySelector<HTMLInputElement>(`[data-cell="${cellName(id, partId)}"]`)?.focus();
  };
  const latest: Omit<RowHandlers, "enter" | "canMark"> = {
    select: (id) => {
      setSelected((old) => {
        const next = new Set(old);
        if (!next.delete(id)) next.add(id);
        return next;
      });
    },
    open: onOpen,
    give: (id) => setGiving([id]),
    missing: (id, partId) => {
      const row = byId.get(id);
      if (row) bulk.didNotWrite([row], partId ? [partId] : config.parts.map((p) => p.id));
    },
    move: (id, partId, by) => {
      // On to the next paper this person can mark, past the ones that belong to someone else.
      let i = visible.findIndex((r) => r.student.id === id) + by;
      while (visible[i] && !desk.canMark(visible[i], partId)) i += by;
      if (visible[i]) focusCell(i, partId);
    },
    paste: (id, partId, text) => {
      const max = config.parts.find((p) => p.id === partId)?.max ?? 0;
      const start = visible.findIndex((r) => r.student.id === id);
      setPaste({ start, ids: visible.slice(start).map((r) => r.student.id), partId, ...parsePaste(text, max) });
    },
  };
  const ref = useRef(latest);
  useEffect(() => void (ref.current = latest));
  const select = useCallback<RowHandlers["select"]>((id) => ref.current.select(id), []);
  const open = useCallback<RowHandlers["open"]>((id) => ref.current.open(id), []);
  const give = useCallback<RowHandlers["give"]>((id) => ref.current.give(id), []);
  const missing = useCallback<RowHandlers["missing"]>((id, partId) => ref.current.missing(id, partId), []);
  const move = useCallback<RowHandlers["move"]>((id, partId, by) => ref.current.move(id, partId, by), []);
  const pasteList = useCallback<RowHandlers["paste"]>((id, partId, text) => ref.current.paste(id, partId, text), []);
  const on = useMemo<RowHandlers>(
    () => ({ select, open, give, missing, move, paste: pasteList, enter: desk.enter, canMark: desk.canMark }),
    [select, open, give, missing, move, pasteList, desk.enter, desk.canMark],
  );

  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f, rows.filter((r) => matchesFilter(r, f, me.id, config)).length])),
    [rows, me.id, config],
  );
  const clear = () => setSelected(new Set());
  const columns = { "--marks": `${config.parts.length * 7}rem` } as CSSProperties;

  if (!rows.length) {
    return (
      <EmptyState
        icon={UsersIcon}
        title={`No students are on ${config.label} yet`}
        description={enterable ? "Add a student when their paper arrives" : "Students show here when their papers arrive"}
        action={enterable && <Button onClick={onAdd}>Add students</Button>}
      />
    );
  }

  return (
    <div className="space-y-3" style={columns}>
      <div className="flex flex-wrap items-center gap-2">
        <InputGroup className="h-11 min-w-0 flex-1 basis-60 md:h-9 md:max-w-72">
          <InputGroupAddon>
            <SearchIcon strokeWidth={1.5} />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            value={state.q}
            onChange={(e) => onState({ ...state, q: e.target.value, lastId: null })}
            placeholder="ID or name"
            aria-label="Search the students of this exam"
            className="text-base md:text-sm"
          />
        </InputGroup>
        <PillSwitcher
          label="Hall"
          options={centreOptions(centres, state.centreId, "All halls")}
          value={state.centreId ?? ""}
          onChange={(v) => onState({ ...state, centreId: v || null, lastId: null })}
          className="h-11 md:h-9"
        />
        {enterable && (
          <Button type="button" variant="outline" className="h-11 rounded-full max-md:w-full md:ml-auto md:h-9" onClick={onAdd}>
            <UserPlusIcon strokeWidth={1.5} /> Add students
          </Button>
        )}
        <div className="hidden basis-full md:block" />
        <ScrollFade orientation="horizontal" className="max-w-full overflow-x-auto [scrollbar-width:none]">
          <SlidingTabs
            aria-label="Show"
            value={state.filter}
            tabs={FILTERS.map((f) => ({
              key: f,
              label: GRID_FILTERS[f],
              count: counts[f],
              onSelect: () => onState({ ...state, filter: f, lastId: null }),
            }))}
          />
        </ScrollFade>
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={SearchIcon} title="No students match" description="Try another filter, hall or name" />
      ) : (
        <div className="bg-card overflow-hidden rounded-xl border">
          <div className={`text-muted-foreground grid min-h-10 grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-3 border-b px-4 text-xs ${GRID_COLUMNS}`}>
            <Checkbox
              aria-label="Choose every student in the list"
              checked={chosen.length === visible.length ? true : chosen.length ? "indeterminate" : false}
              onCheckedChange={(on) => setSelected(on === true ? new Set(visible.map((r) => r.student.id)) : new Set())}
            />
            <span className="md:hidden">{plural(visible.length, "student")}</span>
            <span className="max-md:hidden">Student ID</span>
            <span className="max-md:hidden">Name</span>
            <span className="max-md:hidden">Hall</span>
            <div className="grid gap-3 max-md:hidden" style={{ gridTemplateColumns: `repeat(${config.parts.length}, minmax(0, 1fr))` }}>
              {config.parts.map((p) => (
                <span key={p.id} className="pr-8 text-right whitespace-nowrap">
                  {shortPart(p)} / {p.max}
                </span>
              ))}
            </div>
            <span className="text-right max-md:hidden">Final</span>
            <span className="max-md:hidden">Given to</span>
          </div>
          <ul ref={list} aria-label={`Students of ${config.label}`}>
            {visible.map((r) => (
              <GridRow
                key={r.student.id}
                row={r}
                config={config}
                hall={(r.centreId && halls.get(r.centreId)) || ""}
                people={people}
                states={config.parts.map((p) => desk.stateOf(r.student.id, p.id) ?? "").join(",")}
                selected={selected.has(r.student.id)}
                phone={phone}
                operator={me.operator}
                windowed={visible.length > WINDOW_ROW_LIMIT}
                on={on}
              />
            ))}
          </ul>
        </div>
      )}

      {enterable && (
        <SelectionDock count={chosen.length} onClear={clear}>
          {me.operator && (
            <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={() => setGiving(chosen.map((r) => r.student.id))}>
              Give to
            </Button>
          )}
          <PillSwitcher
            label="Set the hall"
            options={[{ value: "pick", label: "Set hall" }, ...hallChoices(me, centres, null)]}
            value="pick"
            onChange={(v) => {
              void bulk.setHall(chosen.filter((r) => marksIn(me.halls, r.centreId)), v || null, halls.get(v) ?? "no hall");
              clear();
            }}
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="sm" className="rounded-full">
                Did not write
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {[...config.parts.map((p) => ({ label: shortPart(p), ids: [p.id] })), { label: "Every waiting paper", ids: config.parts.map((p) => p.id) }].map((c) => (
                <DropdownMenuItem
                  key={c.label}
                  onSelect={() => {
                    bulk.didNotWrite(chosen, c.ids);
                    clear();
                  }}
                >
                  {c.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {me.operator && (
            <Button type="button" variant="ghost" size="sm" className="rounded-full" onClick={() => setTakingOff(true)}>
              Take off
            </Button>
          )}
        </SelectionDock>
      )}

      {takingOff && (
        <TakeOffDialog
          desk={desk}
          bulk={bulk}
          chosen={chosen}
          onClose={(done) => {
            setTakingOff(false);
            if (done) clear();
          }}
        />
      )}
      {giving && (
        <AssignDialog
          bulk={bulk}
          rows={rows}
          targets={giving.flatMap((id) => byId.get(id) ?? [])}
          parts={config.parts}
          team={team}
          today={today}
          onClose={(given) => {
            setGiving(null);
            if (given) clear();
          }}
        />
      )}
      {paste && <PasteDialog desk={desk} paste={paste} rows={byId} onClose={() => setPaste(null)} />}
    </div>
  );
}

function TakeOffDialog({ desk, bulk, chosen, onClose }: { desk: Desk; bulk: Bulk; chosen: SheetRow[]; onClose: (done: boolean) => void }) {
  const { label, parts } = desk.config;
  const empty = chosen.filter((r) => r.sheetId && parts.every((p) => entryOf(r, p.id).status === "waiting"));
  const kept = chosen.length - empty.length;
  return (
    <StepSheet open onOpenChange={(open) => !open && onClose(false)} title={`Take students off ${label}`} description="Take off the students with no marks">
      <div className="grid gap-4 text-sm">
        <p>
          {empty.length
            ? `${plural(empty.length, "student")} with no marks will leave ${label}. They stay in Student details, and you can add them again.`
            : "Everyone chosen has a mark or Did not write, so nobody can be taken off."}
        </p>
        {empty.length > 0 && kept > 0 && (
          <p className="text-muted-foreground">
            {plural(kept, "student")} with a mark or Did not write {kept === 1 ? "stays" : "stay"} on the exam
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" autoFocus onClick={() => onClose(false)}>
            {empty.length ? "Cancel" : "Close"}
          </Button>
          {empty.length > 0 && (
            <StatefulButton
              variant="destructive"
              onClick={async () => {
                const ok = await bulk.takeOff(empty.map((r) => r.student.id));
                if (ok) onClose(true);
                return ok;
              }}
            >
              Take off
            </StatefulButton>
          )}
        </div>
      </div>
    </StepSheet>
  );
}

/** Nothing pasted is saved before the person has seen which rows it goes to. */
function PasteDialog({ desk, paste, rows, onClose }: { desk: Desk; paste: Paste; rows: ReadonlyMap<string, SheetRow>; onClose: () => void }) {
  const part = desk.config.parts.find((p) => p.id === paste.partId);
  const { pairs, past } = pasteTargets(paste.values, paste.ids, rows);
  const usable = pairs.filter((x) => desk.canMark(x.row, paste.partId));
  const over = usable.filter((x) => {
    const e = entryOf(x.row, paste.partId);
    return e.status !== "waiting" && e.marks !== x.marks;
  });
  const first = usable[0]?.row.student.name;
  const last = usable.at(-1)?.row.student.name;

  return (
    <StepSheet open onOpenChange={(open) => !open && onClose()} title={`Fill ${plural(usable.length, "mark")} of ${part?.name}?`} description="Check the pasted marks">
      <div className="grid gap-4 text-sm">
        {usable.length > 0 ? (
          <p>
            Starting at row {paste.start + 1}, from {first}
            {usable.length > 1 && ` to ${last}`}, in the order of the list
          </p>
        ) : (
          <p>None of the pasted lines can be used here</p>
        )}
        <ul className="text-muted-foreground grid gap-1">
          {over.length > 0 && <li className="text-foreground">{plural(over.length, "saved mark")} will change</li>}
          {paste.bad.length > 0 && (
            <li>
              {paste.bad.length === 1 ? "Line" : "Lines"} {paste.bad.slice(0, 12).join(", ")}
              {paste.bad.length > 12 && ` and ${paste.bad.length - 12} more`} {paste.bad.length === 1 ? "is" : "are"} not a mark out of {part?.max}, left as {paste.bad.length === 1 ? "it is" : "they are"}
            </li>
          )}
          {pairs.length > usable.length && <li>{plural(pairs.length - usable.length, "paper")} given to another marker, left as they are</li>}
          {past > 0 && <li>{plural(past, "line")} past the end of the list, left out</li>}
        </ul>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            autoFocus
            disabled={!usable.length}
            onClick={() => {
              for (const x of usable) desk.enter(x.row, paste.partId, "marked", x.marks);
              onClose();
            }}
          >
            Fill
          </Button>
        </div>
      </div>
    </StepSheet>
  );
}
