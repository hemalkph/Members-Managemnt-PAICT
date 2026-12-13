"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  BottomNavigation,
  BottomNavigationHighlight,
  BottomNavigationHighlightItem,
  BottomNavigationItem,
  BottomNavigationLabel,
} from "@animate-ui/react/primitives/bottom-navigation";
import { ChartColumnIcon, CloudOffIcon, ListIcon, LockIcon, PencilLineIcon, UsersIcon } from "lucide-react";
import { StickyBanner } from "@/components/aceternity/sticky-banner";
import { EmptyState } from "@/components/empty-state";
import { useBulk } from "@/components/marks/bulk";
import type { ResultsState } from "@/components/marks/results-view";
import { MarkView } from "@/components/marks/mark-view";
import { plural } from "@/components/marks/parts";
import { TopBar, VIEWS, type DeskDialog } from "@/components/marks/top-bar";
import { useDesk } from "@/components/marks/use-desk";
import { useOnlineCheck } from "@/components/marks/use-online-check";
import { Button } from "@/components/ui/button";
import type { Centre } from "@/lib/marks/details-queries";
import type { GridFilter } from "@/lib/marks/grid";
import { deskCookie, type DeskPrefs, type DeskView } from "@/lib/marks/prefs";
import type { DeskData, DeskExam, ExamPapers } from "@/lib/marks/queries";
import { onlineHallId } from "@/lib/marks/online-sheet";
import { marksIn, type HallPeople, type Me, type TeamMember } from "@/lib/marks/types";
import { cn } from "@/lib/utils";

const MarksGrid = dynamic(() => import("@/components/marks/marks-grid").then((m) => m.MarksGrid));
const ResultsView = dynamic(() => import("@/components/marks/results-view").then((m) => m.ResultsView));
const TeamView = dynamic(() => import("@/components/marks/team-view").then((m) => m.TeamView));
const OpenExamDialog = dynamic(() => import("@/components/marks/open-exam-dialog").then((m) => m.OpenExamDialog));
const LockExamDialog = dynamic(() => import("@/components/marks/lock-exam-dialog").then((m) => m.LockExamDialog));
const ShortcutsSheet = dynamic(() => import("@/components/marks/shortcuts-sheet").then((m) => m.ShortcutsSheet));
const NeedsLook = dynamic(() => import("@/components/marks/needs-look").then((m) => m.NeedsLook));
const ShareDialog = dynamic(() => import("@/components/marks/share-dialog").then((m) => m.ShareDialog));
const AddSheetsDialog = dynamic(() => import("@/components/marks/add-sheets-dialog").then((m) => m.AddSheetsDialog));
const ExportDialog = dynamic(() => import("@/components/marks/export-dialog").then((m) => m.ExportDialog));
const RemoveExamDialog = dynamic(() => import("@/components/marks/remove-exam-dialog").then((m) => m.RemoveExamDialog));
const HallsDialog = dynamic(() => import("@/components/marks/halls-dialog").then((m) => m.HallsDialog));
const ImportDialog = dynamic(() => import("@/components/marks/import-dialog").then((m) => m.ImportDialog));
const SchemeSheet = dynamic(() => import("@/components/marks/scheme-sheet").then((m) => m.SchemeSheet));
const OnlineCheckDialog = dynamic(() => import("@/components/marks/online-check-dialog").then((m) => m.OnlineCheckDialog));

const ICONS = { mark: PencilLineIcon, all: ListIcon, results: ChartColumnIcon, team: UsersIcon };
/** A short drop in the connection is not worth a line on the page. */
const OFFLINE_AFTER = 10_000;
const remember = (name: Parameters<typeof deskCookie>[0], value: string | null) => {
  document.cookie = deskCookie(name, value);
};

type Props = {
  exams: DeskExam[];
  papers: Record<string, ExamPapers>;
  team: TeamMember[];
  centres: Centre[];
  prefs: DeskPrefs;
  me: Me;
  today: string;
  mainAdmin: boolean;
  /** Only for an Operator. */
  hallPeople: HallPeople | null;
};
export type GridState = { filter: GridFilter; centreId: string | null; q: string; lastId: string | null };

export function MarksWorkspace({ data, ...props }: Props & { data: DeskData | null }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [opening, setOpening] = useState(false);
  const closed = props.exams.filter((e) => !e.state);
  const go = (examId: string) => {
    remember("exam", examId);
    startTransition(() => router.push(`/admin/marks?exam=${examId}`, { scroll: false }));
  };

  const removed = () => {
    remember("exam", null);
    startTransition(() => router.replace("/admin/marks", { scroll: false }));
  };

  return (
    <>
      <h1 className="sr-only">Marks desk</h1>
      {data ? (
        <Desk key={data.config.examId} {...props} data={data} onExam={go} onOpenExam={() => setOpening(true)} onRemoved={removed} />
      ) : (
        <EmptyState
          icon={PencilLineIcon}
          title="No exam is open for marking"
          description={props.me.operator ? "Open an exam, then add students as their papers arrive" : "An Operator opens the exam first. It shows here after that."}
          action={props.me.operator && <Button onClick={() => setOpening(true)}>Open an exam</Button>}
        />
      )}
      {opening && (
        <OpenExamDialog
          exams={closed}
          papers={props.papers}
          editing={null}
          onClose={() => setOpening(false)}
          onOpened={(id) => {
            setOpening(false);
            go(id);
          }}
        />
      )}
    </>
  );
}

function Desk({
  data,
  exams,
  team,
  centres,
  prefs,
  me,
  today,
  mainAdmin,
  hallPeople,
  onExam,
  onOpenExam,
  onRemoved,
}: Props & { data: DeskData; onExam: (id: string) => void; onOpenExam: () => void; onRemoved: () => void }) {
  const [view, setView] = useState<DeskView>(prefs.view);
  const [lastHall, setCentreId] = useState(prefs.centreId);
  // A marker always has one of their own halls on the desk.
  const centreId = centres.some((c) => c.id === lastHall) && marksIn(me.halls, lastHall) ? lastHall : (me.halls?.[0] ?? null);
  const desk = useDesk(data, me, centreId);
  const bulk = useBulk(desk);
  const onlineId = onlineHallId(centres);
  // Operators check every hall; a marker only the Online hall they mark.
  const online = me.canEnter && (me.operator || (!!onlineId && !!me.halls?.includes(onlineId)));
  useOnlineCheck(desk, online);
  const [partId, setPartId] = useState(prefs.partId);
  const [dialog, setDialog] = useState<DeskDialog | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  /** The view the slip was opened from, so closing it goes back there. */
  const [from, setFrom] = useState<DeskView | null>(null);
  const [grid, setGrid] = useState<GridState>({ filter: "all", centreId: null, q: "", lastId: null });
  const [results, setResults] = useState<ResultsState>({ who: "all", sort: { key: "rank", desc: false }, q: "", picked: null, all: false, lastId: null });
  const people = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);

  const { problem, since, unsent, stored } = desk.sending;
  const offline = useOlderThan(problem ? since : null, OFFLINE_AFTER);

  const show = (next: DeskView) => {
    setView(next);
    setFrom(null);
    remember("view", next);
  };
  const open = (id: string | null) => {
    setOpenId(id);
    if (!id && from) {
      setFrom(null);
      setView(from);
    }
  };
  const openFrom = (id: string) => {
    setOpenId(id);
    setFrom(view);
    setView("mark");
  };
  const close = () => setDialog(null);

  return (
    <div className="space-y-4 max-md:pb-20">
      <TopBar
        desk={desk}
        exams={exams}
        view={view}
        onView={show}
        onExam={onExam}
        onDialog={(d) => (d === "open" ? onOpenExam() : setDialog(d))}
        online={online && (me.operator || desk.answerSheets.some((s) => s.url))}
      />
      <StickyBanner icon={offline || !stored ? CloudOffIcon : LockIcon}>
        {offline && unsent > 0
          ? `${problem === "offline" ? "No connection" : problem}, ${plural(unsent, "mark")} ${unsent === 1 ? "is" : "are"} waiting on this device`
          : !stored
            ? "This browser cannot keep marks on the device. Stay on the page until they are saved."
            : desk.config.state === "locked"
              ? `${desk.config.label} is locked, marks are read only`
              : me.halls && !me.halls.length
                ? "You have no hall yet, so marks are read only. An Operator gives you one."
              : null}
      </StickyBanner>

      {view === "mark" ? (
        <MarkView
          desk={desk}
          people={people}
          centres={centres}
          since={data.now}
          openId={openId}
          onOpenId={open}
          centreId={centreId}
          onCentre={(id) => {
            setCentreId(id);
            remember("centre", id);
          }}
          partId={partId}
          onPart={(id) => {
            setPartId(id);
            remember("part", id);
          }}
          onShortcuts={() => setDialog("keys")}
          onSchemes={() => setDialog("scheme")}
        />
      ) : view === "all" ? (
        <MarksGrid
          desk={desk}
          bulk={bulk}
          team={team}
          people={people}
          centres={centres}
          today={today}
          state={grid}
          onState={setGrid}
          onAdd={() => setDialog("add")}
          onOpen={(id) => {
            setGrid((g) => ({ ...g, lastId: id }));
            openFrom(id);
          }}
        />
      ) : view === "results" ? (
        <ResultsView
          desk={desk}
          people={people}
          centres={centres}
          state={results}
          onState={setResults}
          onOpen={(id) => {
            setResults((r) => ({ ...r, lastId: id }));
            openFrom(id);
          }}
        />
      ) : (
        <TeamView
          desk={desk}
          bulk={bulk}
          team={team}
          centres={centres}
          today={today}
          onShare={() => setDialog("share")}
          onAdd={() => setDialog("add")}
        />
      )}

      <BottomNavigation
        aria-label="View"
        value={view}
        onValueChange={(v) => show(v as DeskView)}
        // The buttons above the phone keyboard take this place while a mark is typed.
        className="glass-bar fixed inset-x-0 bottom-0 z-30 border-t px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden [body:has([data-mark-dock])_&]:hidden"
      >
        <BottomNavigationHighlight className="bg-muted rounded-xl">
          <div className="grid grid-cols-4">
            {VIEWS.map((v) => {
              const Icon = ICONS[v.value];
              return (
                <BottomNavigationHighlightItem key={v.value} value={v.value}>
                  <BottomNavigationItem
                    value={v.value}
                    asChild
                  >
                    <button
                      type="button"
                      className={cn(
                        "flex h-14 w-full flex-col items-center justify-center gap-1 text-xs",
                        v.value === view ? "text-foreground" : "text-muted-foreground",
                      )}
                    >
                      <Icon className="size-5" strokeWidth={1.5} />
                      <BottomNavigationLabel>{v.label}</BottomNavigationLabel>
                    </button>
                  </BottomNavigationItem>
                </BottomNavigationHighlightItem>
              );
            })}
          </div>
        </BottomNavigationHighlight>
      </BottomNavigation>

      {dialog === "settings" && (
        <OpenExamDialog
          exams={[]}
          papers={{}}
          editing={{ config: desk.config, rows: desk.rows }}
          onClose={close}
          onOpened={() => {
            close();
            void desk.refresh();
          }}
        />
      )}
      {dialog === "lock" && <LockExamDialog desk={desk} bulk={bulk} onClose={close} />}
      {dialog === "remove" && <RemoveExamDialog desk={desk} onClose={close} onRemoved={onRemoved} />}
      {dialog === "halls" && hallPeople && <HallsDialog {...hallPeople} centres={centres} mainAdmin={mainAdmin} onClose={close} />}
      {dialog === "keys" && <ShortcutsSheet onClose={close} />}
      {dialog === "look" && <NeedsLook desk={desk} exams={exams} onClose={close} />}
      {dialog === "share" && (
        <ShareDialog desk={desk} bulk={bulk} team={team} centres={centres} today={today} onHalls={() => setDialog("halls")} onClose={close} />
      )}
      {dialog === "add" && (
        <AddSheetsDialog
          desk={desk}
          centres={centres}
          centreId={centreId}
          onClose={close}
          onOpen={(id) => {
            close();
            openFrom(id);
          }}
        />
      )}
      {dialog === "import" && <ImportDialog desk={desk} centres={centres} onClose={close} />}
      {dialog === "online" && <OnlineCheckDialog desk={desk} centres={centres} onClose={close} />}
      {dialog === "scheme" && <SchemeSheet examId={desk.examId} exam={desk.config.label} onClose={close} />}
      {dialog === "export" && <ExportDialog desk={desk} centres={centres} people={people} onClose={close} onLook={() => setDialog("look")} />}
    </div>
  );
}

/** true once `since` is more than `ms` ago. */
function useOlderThan(since: number | null, ms: number): boolean {
  const [past, setPast] = useState<number | null>(null);
  useEffect(() => {
    if (since === null) return;
    const t = setTimeout(() => setPast(since), Math.max(0, since + ms - Date.now()));
    return () => clearTimeout(t);
  }, [since, ms]);
  return since !== null && past === since;
}
