"use client";

import { useEffect, useMemo, useState, type Ref } from "react";
import { Command as CommandPrimitive } from "cmdk";
import { SearchIcon, UserPlusIcon } from "lucide-react";
import { IndexBoxes } from "@/components/marks/index-boxes";
import { EntryText, shortPart } from "@/components/marks/parts";
import { CommandGroup, CommandItem, CommandList } from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";
import { findStudentsAction } from "@/lib/actions/marks";
import { searchCommand } from "@/lib/marks/mark-flow";
import { buildIndex, searchStudents } from "@/lib/marks/search";
import { cn } from "@/lib/utils";
import { entryOf, type Part, type SheetRow, type StudentLite } from "@/lib/marks/types";

const NEW = "new";

/**
 * Finds the student while the paper is in hand. It searches in memory, so nothing waits for the network.
 * Only when hardly anyone is found does it also ask for students of other exam years.
 */
export function StudentSearch({
  ref,
  students,
  rows,
  parts,
  centreName,
  canAdd,
  onPick,
  onAdd,
  onCentre,
  onShortcuts,
  onLast,
  adding = false,
  autoFocus,
}: {
  ref: Ref<HTMLInputElement>;
  students: ReadonlyMap<string, StudentLite>;
  rows: ReadonlyMap<string, SheetRow>;
  parts: Part[];
  centreName: (id: string | null) => string;
  canAdd: boolean;
  onPick: (student: StudentLite) => void;
  onAdd: (typed: string) => void;
  onCentre?: () => void;
  onShortcuts?: () => void;
  /** Arrow up in an empty search opens the last student again. */
  onLast?: () => void;
  /** Choosing who to add: whoever is on the exam already says so. */
  adding?: boolean;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState("");
  const [value, setValue] = useState("");
  const [others, setOthers] = useState<{ q: string; found: StudentLite[] }>({ q: "", found: [] });

  const index = useMemo(() => buildIndex([...students.values()]), [students]);
  const found = useMemo(() => searchStudents(index, q), [index, q]);
  const typed = q.trim();
  const ask = canAdd && typed.length >= 3 && found.length < 3;

  useEffect(() => {
    if (!ask) return;
    const t = setTimeout(async () => {
      const res = await findStudentsAction(typed).catch(() => null);
      if (res?.ok) setOthers({ q: typed, found: res.data ?? [] });
    }, 300);
    return () => clearTimeout(t);
  }, [ask, typed]);

  const elsewhere = ask && others.q === typed ? others.found.filter((s) => !students.has(s.id)) : [];
  const first = found[0]?.id ?? elsewhere[0]?.id ?? NEW;
  const ids = [...found, ...elsewhere].map((s) => s.id);
  // A new letter starts from the best match again, unless the chosen student is still in the list.
  const active = ids.includes(value) || value === NEW ? value : first;

  const pick = (s: StudentLite) => {
    setQ("");
    setValue("");
    onPick(s);
  };

  const item = (s: StudentLite) => {
    const row = rows.get(s.id);
    const done = row ? parts.filter((p) => entryOf(row, p.id).status !== "waiting") : [];
    return (
      <CommandItem key={s.id} value={s.id} onSelect={() => pick(s)} className="hover:bg-accent/50 min-h-12 gap-3 px-3">
        <IndexBoxes no={s.no} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{s.name}</span>
          <span className="text-muted-foreground block truncate text-xs">
            {[adding && row && "On this exam", `${s.year} A/L`, s.district, centreName(row?.centreId ?? s.centreId)].filter(Boolean).join(", ")}
          </span>
        </span>
        {!adding && done.length > 0 && (
          <span className="text-muted-foreground shrink-0 text-right text-xs">
            {done.map((p) => (
              <span key={p.id} className="block">
                {shortPart(p)} <EntryText entry={entryOf(row!, p.id)} />
              </span>
            ))}
          </span>
        )}
      </CommandItem>
    );
  };

  return (
    <CommandPrimitive
      shouldFilter={false}
      // A nudge of the mouse must not move Enter from the student to "Add as a new student".
      disablePointerSelection
      value={active}
      onValueChange={setValue}
      className="relative z-10"
      label="Find a student"
    >
      <div className="bg-card focus-within:border-ring focus-within:ring-ring/50 flex h-14 items-center gap-3 rounded-xl border px-4 transition-shadow focus-within:ring-[3px]">
        <SearchIcon className="text-muted-foreground size-[18px] shrink-0" strokeWidth={1.5} aria-hidden />
        <CommandPrimitive.Input
          ref={ref}
          autoFocus={autoFocus}
          value={q}
          onValueChange={(next) => {
            const command = searchCommand(next);
            const act = command === "centre" ? onCentre : command === "shortcuts" ? onShortcuts : undefined;
            if (act) return act();
            setValue("");
            setQ(next);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQ("");
            if (e.key === "ArrowUp" && !q && onLast) {
              e.preventDefault();
              onLast();
            }
          }}
          placeholder="Last digits of the ID, or the name"
          aria-label="Find a student"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="go"
          className="placeholder:text-muted-foreground h-full min-w-0 flex-1 bg-transparent text-base outline-none"
        />
        {(q || !adding) && <Kbd className="hidden md:inline-flex">{q ? "Enter" : "/"}</Kbd>}
      </div>
      {typed && (
        <CommandList
          className={cn(
            "bg-popover absolute inset-x-0 top-full mt-2 rounded-xl border p-1 shadow-lg",
            adding ? "max-h-66" : "max-h-[min(28rem,60dvh)]",
          )}
        >
          {found.map(item)}
          {elsewhere.length > 0 && <CommandGroup heading="Other exam years">{elsewhere.map(item)}</CommandGroup>}
          {!canAdd && !found.length && <p className="text-muted-foreground px-3 py-4 text-sm">Nobody in the list matches</p>}
          {canAdd && <CommandItem
            value={NEW}
            onSelect={() => {
              setQ("");
              setValue("");
              onAdd(typed);
            }}
            className="hover:bg-accent/50 min-h-11 gap-3 px-3"
          >
            <UserPlusIcon strokeWidth={1.5} /> Add as a new student
            <span className="text-muted-foreground ml-auto text-xs">To check later</span>
          </CommandItem>}
        </CommandList>
      )}
    </CommandPrimitive>
  );
}
