"use client";

import { useDeferredValue, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDownIcon, HistoryIcon, PlusIcon, SearchIcon, SquareKanbanIcon, TableIcon, XIcon } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/animate-ui/components/radix/dialog";
import { useIsMobile } from "@/hooks/use-mobile";
import { isLate, LATE_DAYS, matches, NO_FILTER, type Filter } from "@/lib/issues/rules";
import { ISSUE_KINDS, ISSUE_STATUSES, KIND, STATUS, type FoundStudent, type Issue, type IssueKind, type IssuesSetup } from "@/lib/issues/types";
import { cn } from "@/lib/utils";
import { liveApi, type IssuesApi } from "./api";
import { BoardView } from "./board-view";
import { HistoryView } from "./history-view";
import { ImportDialog } from "./import-dialog";
import { NewIssueForm, NewIssueRow, type Seed } from "./new-issue";
import { FormDialog } from "./form-dialog";
import { PhoneList, SheetView } from "./sheet-view";
import { TeamDialog, type Candidate } from "./team-dialog";
import { TicketPanel } from "./ticket-panel";
import { Btn, Face, FIELD, FOCUS, KindTag, PickMenu, StatusTag, Toggle } from "./ui";
import { useIssues } from "./use-issues";

const VIEWS = { sheet: ["Sheet", TableIcon], board: ["Board", SquareKanbanIcon], history: ["History", HistoryIcon] } as const;
type View = keyof typeof VIEWS;

/** The open ticket lives in the address, so a notification can open one and Back on a phone closes it. */
function useOpen(): [string | null, (id: string | null) => void] {
  const open = useSearchParams().get("open");
  const pushed = useRef(false);
  return [
    open,
    (id) => {
      const url = new URL(window.location.href);
      if (id) {
        url.searchParams.set("open", id);
        if (open) window.history.replaceState(null, "", url);
        else {
          window.history.pushState(null, "", url);
          pushed.current = true;
        }
      } else if (open && pushed.current) {
        pushed.current = false;
        window.history.back();
      } else if (open) {
        url.searchParams.delete("open");
        window.history.replaceState(null, "", url);
      }
    },
  ];
}

/** The exam years people work with: this one and the next two, and any an issue has. */
function examYears(issues: Issue[], today: string): number[] {
  const now = Number(today.slice(0, 4));
  return [...new Set([now, now + 1, now + 2, ...issues.flatMap((i) => i.exam_year ?? [])])].sort((a, b) => a - b);
}

export function IssuesWorkspace({
  me,
  setup,
  issues: initial,
  older = 0,
  candidates,
  today,
  api = liveApi,
}: {
  me: { id: string; name: string };
  setup: IssuesSetup;
  issues: Issue[];
  /** Resolved issues from long ago that are not loaded. */
  older?: number;
  /** People a main admin can add; empty for everyone else. */
  candidates: Candidate[];
  today: string;
  api?: IssuesApi;
}) {
  const store = useIssues(api, setup, me, initial);
  const router = useRouter();
  const phone = useIsMobile();
  const owner = setup.role === "owner";
  const [view, setView] = useState<View>("sheet");
  const [open, setOpen] = useOpen();
  const [dialog, setDialog] = useState<"team" | "import" | "form" | "new" | null>(null);
  const [seed, setSeed] = useState<Seed | null>(null);
  const years = examYears(store.issues, today);
  // The year most of the open issues are in.
  const [filter, setFilter] = useState<Filter>(() => {
    const count = (y: number) => initial.filter((i) => i.exam_year === y && i.status !== "resolved").length;
    return { ...NO_FILTER, year: [...examYears(initial, today)].sort((a, b) => count(b) - count(a))[0] };
  });
  const set = (part: Partial<Filter>) => setFilter((f) => ({ ...f, ...part }));

  const q = useDeferredValue(filter.q);
  const onBoard = view === "board";
  // A search looks in every year, so nobody has to guess the tab.
  const used: Filter = { ...filter, q, year: q.trim() ? null : filter.year, status: onBoard ? null : filter.status };
  const rows = store.issues.filter((i) => matches(i, used, setup.team, today));
  const openCount = (list: Issue[]) => list.filter((i) => i.status !== "resolved").length;
  const late = store.issues.filter((i) => isLate(i, today)).length;
  const noId = store.issues.filter((i) => !i.student_no).length;
  const filtered = filter.q || filter.holder !== null || filter.kind || filter.status || filter.late || filter.noId;

  const another = (student: FoundStudent) => {
    setSeed({ key: Date.now(), student });
    setOpen(null);
    if (phone) setDialog("new");
    else setView("sheet");
  };
  const newIssue = {
    api, store, setup, me: me.id, today, year: filter.year, years, seed, onOpen: setOpen,
    // Saved in another year than the tab: show that year, so the new row is in sight.
    onSaved: (year: number) => {
      setSeed(null);
      set({ q: "", ...(filter.year !== null && { year }) });
    },
  };
  const list = { rows, store, setup, me: me.id, today, open, onOpen: setOpen, filterKey: JSON.stringify(used) };

  const pick = "bg-card hover:bg-accent inline-flex h-10 items-center gap-1.5 border px-2.5 text-sm md:h-8 [&_svg]:size-3";
  const holderName = filter.holder === null ? "Everyone" : filter.holder === "" ? "Nobody yet" : filter.holder === me.id ? "Me" : (setup.team.find((t) => t.id === filter.holder)?.name.split(" ")[0] ?? "Everyone");
  const people = [...setup.team].sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id));

  return (
    <div className={cn("flex flex-col gap-3 text-sm", view === "sheet" && "md:h-[calc(100dvh-5.5rem)] md:min-h-96")}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-xl font-medium tracking-tight">Student issues</h1>
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="tabular-nums">
            {openCount(store.issues)} open
            {late > 0 && `, ${late} waiting more than ${LATE_DAYS} days`}
          </span>
          {store.here.length > 0 && (
            <span className="flex items-center gap-1">
              {store.here.map((p) => (
                <Face key={p.id} name={p.name} />
              ))}
              {store.here.map((p) => p.name.split(" ")[0]).join(", ")} {store.here.length > 1 ? "are" : "is"} here now
            </span>
          )}
        </p>
        {owner && (
          <div className="flex gap-2 sm:ml-auto">
            <Btn onClick={() => setDialog("import")} className="font-normal">
              Excel sheet
            </Btn>
            <Btn onClick={() => setDialog("form")} className="font-normal">
              Student form
            </Btn>
            <Btn onClick={() => setDialog("team")} className="font-normal">
              Who works here
            </Btn>
          </div>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="View" className="bg-muted flex rounded-lg p-0.5">
          {(Object.keys(VIEWS) as View[]).map((v) => {
            const [label, Icon] = VIEWS[v];
            return (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn("flex h-9 items-center gap-1.5 rounded-md px-2.5 transition-colors md:h-7", FOCUS, view === v ? "bg-card font-medium shadow-xs" : "text-muted-foreground hover:text-foreground")}
              >
                <Icon className="size-3.5 max-sm:hidden" /> {label}
              </button>
            );
          })}
        </div>
        {phone && (
          <Btn tone="main" onClick={() => (setSeed(null), setDialog("new"))} className="ml-auto h-10">
            <PlusIcon /> New issue
          </Btn>
        )}
        {view !== "history" && (
          <>
            <div className="relative min-w-full flex-1 sm:min-w-56">
              <SearchIcon aria-hidden className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search"
                placeholder="Ticket, name, number, ID"
                value={filter.q}
                onChange={(e) => set({ q: e.target.value })}
                className={cn(FIELD, "pl-8 md:h-8")}
              />
            </div>
            <PickMenu
              label={`Assigned to: ${holderName}`}
              value={filter.holder ?? "all"}
              options={[
                { value: "all", label: "Everyone" },
                ...people.map((t) => ({ value: t.id, label: t.id === me.id ? "Me" : t.name, show: <><Face name={t.name} />{t.id === me.id ? "Me" : t.name}</> })),
                { value: "", label: "Nobody yet" },
              ]}
              onPick={(v) => set({ holder: v === "all" ? null : v })}
              className={cn(pick, filter.holder !== null && "border-primary/50 bg-primary/12")}
            >
              {holderName} <ChevronDownIcon />
            </PickMenu>
            <PickMenu
              label={`Category: ${filter.kind ? KIND[filter.kind].label : "all"}`}
              value={filter.kind ?? "all"}
              options={[{ value: "all", label: "All categories" }, ...ISSUE_KINDS.map((k) => ({ value: k, label: KIND[k].label, show: <KindTag kind={k} /> }))]}
              onPick={(v) => set({ kind: v === "all" ? null : (v as IssueKind) })}
              className={cn(pick, filter.kind && "border-primary/50 bg-primary/12")}
            >
              {filter.kind ? KIND[filter.kind].label : "All categories"} <ChevronDownIcon />
            </PickMenu>
            {!onBoard && (
              <PickMenu
                label={`Status: ${filter.status === "open" ? "not resolved" : filter.status ? STATUS[filter.status] : "all"}`}
                value={filter.status ?? "all"}
                options={[{ value: "all", label: "All statuses" }, { value: "open", label: "Not resolved" }, ...ISSUE_STATUSES.map((s) => ({ value: s, label: STATUS[s], show: <StatusTag status={s} /> }))]}
                onPick={(v) => set({ status: v === "all" ? null : (v as Filter["status"]) })}
                className={cn(pick, filter.status && "border-primary/50 bg-primary/12")}
              >
                {filter.status === "open" ? "Not resolved" : filter.status ? STATUS[filter.status] : "All statuses"} <ChevronDownIcon />
              </PickMenu>
            )}
            {(late > 0 || filter.late) && (
              <Toggle on={filter.late} onClick={() => set({ late: !filter.late })}>
                Waiting long <span className="text-destructive tabular-nums">{late}</span>
              </Toggle>
            )}
            {(noId > 0 || filter.noId) && (
              <Toggle on={filter.noId} onClick={() => set({ noId: !filter.noId })}>
                No student ID <span className="text-muted-foreground tabular-nums">{noId}</span>
              </Toggle>
            )}
            {filtered && (
              <Btn tone="plain" onClick={() => setFilter((f) => ({ ...NO_FILTER, year: f.year }))} className="px-2 font-normal">
                <XIcon /> Clear
              </Btn>
            )}
          </>
        )}
      </div>

      {view === "history" ? (
        <HistoryView api={api} setup={setup} me={me.id} today={today} steps={store.steps} onOpen={setOpen} />
      ) : (
        <div className={cn(!onBoard && "bg-card flex min-h-0 flex-col overflow-clip rounded-xl border", onBoard && "grid gap-2")}>
          {onBoard ? (
            <BoardView {...list} onSheet={(status) => (setView("sheet"), set({ status }))} />
          ) : phone ? (
            <PhoneList {...list} />
          ) : (
            <SheetView {...list} first={<NewIssueRow {...newIssue} />} />
          )}
          {/* On a phone the years stay at the bottom of the screen, as the tabs of a sheet do. */}
          <footer className={cn("md:bg-muted/60 gap-1 md:flex md:flex-wrap md:items-center md:p-1.5", phone && "contents", !onBoard ? "md:border-t" : "rounded-xl")}>
            <div role="group" aria-label="Exam year" className={cn("flex flex-wrap gap-1", phone && "bg-muted sticky bottom-0 z-10 order-last p-1.5", phone && (onBoard ? "rounded-xl" : "border-t"))}>
              {[...years, null].map((y) => {
                const n = openCount(store.issues.filter((i) => y === null || i.exam_year === y));
                return (
                  <button
                    key={y ?? "all"}
                    type="button"
                    aria-pressed={filter.year === y}
                    onClick={() => set({ year: y })}
                    className={cn("flex h-9 items-baseline gap-1.5 rounded-md px-3 leading-9 tabular-nums transition-colors md:h-7 md:leading-7", FOCUS, filter.year === y ? "bg-card font-medium shadow-xs" : "text-muted-foreground hover:bg-card/60")}
                  >
                    {y ?? "All"} {n > 0 && (
                      <span className="text-muted-foreground text-xs font-normal">
                        {n} <span className="max-md:sr-only">open</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <p role="status" className="text-muted-foreground flex items-center gap-2 px-3 text-xs tabular-nums max-md:min-h-10 md:ml-auto md:px-1.5">
              {q.trim() && "In every year: "}
              {openCount(rows)} open, {rows.length} shown
              {older > 0 && (
                <Btn tone="plain" onClick={() => router.push("?all=1", { scroll: false })} className="px-2 text-xs font-normal">
                  Load {older} older
                </Btn>
              )}
            </p>
          </footer>
        </div>
      )}

      <TicketPanel id={open} api={api} store={store} setup={setup} me={me.id} today={today} years={years} onOpen={setOpen} onClose={() => setOpen(null)} onAnother={another} />

      {phone && (
        <Dialog open={dialog === "new"} onOpenChange={(o) => setDialog(o ? "new" : null)}>
          <DialogContent aria-describedby={undefined} data-lenis-prevent className="top-3 mt-0 gap-3 p-4">
            <DialogTitle className="text-base">New issue</DialogTitle>
            <NewIssueForm {...newIssue} onOpen={(id) => (setDialog(null), setOpen(id))} onDone={() => setDialog(null)} />
          </DialogContent>
        </Dialog>
      )}
      {owner && (
        <>
          <TeamDialog open={dialog === "team"} onOpenChange={(o) => setDialog(o ? "team" : null)} api={api} store={store} setup={setup} candidates={candidates} />
          <FormDialog open={dialog === "form"} onOpenChange={(o) => setDialog(o ? "form" : null)} api={api} store={store} setup={setup} />
          <ImportDialog open={dialog === "import"} onOpenChange={(o) => setDialog(o ? "import" : null)} api={api} store={store} setup={setup} today={today} />
        </>
      )}
    </div>
  );
}
