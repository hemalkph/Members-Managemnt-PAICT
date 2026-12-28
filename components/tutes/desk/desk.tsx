"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { toast } from "sonner";
import { classHues } from "@/components/paper/folder";
import { SOFT, undoToast } from "@/components/paper/kit";
import { TuteDeskContext, useTuteDesk, type Place, type Tute, type TuteDeskState, type TutePage } from "@/components/tutes/desk/context";
import { FindBox } from "@/components/tutes/desk/find";
import { FolderRow, OpenFolder } from "@/components/tutes/desk/folders";
import { Pop } from "@/components/tutes/desk/parts";
import { PrintOrder } from "@/components/tutes/desk/print-order";
import { PastSlips, StockChanges } from "@/components/tutes/desk/records";
import { Shelf } from "@/components/tutes/desk/shelf";
import { isOpen, NewTute, TuteCard } from "@/components/tutes/desk/tute";
import { useGiving } from "@/components/tutes/desk/use-giving";
import { MonthNav } from "@/components/paper/month-nav";
import { assignClassTutesAction, removeClassTuteAction } from "@/lib/actions/class-ops";
import { giveTuteLaterAction } from "@/lib/actions/tutes";
import { attempt } from "@/lib/core/action-result";
import type { getTuteWorkspace } from "@/lib/tutes/queries";
import { givingNow, stillNeeded } from "@/lib/tutes/folders";
import "@/components/post/sheet/sheet.css";
import "./desk.css";

type Props = Awaited<ReturnType<typeof getTuteWorkspace>> & {
  month: string;
  today: string;
  canEdit: boolean;
  canPlan: boolean;
  /** What a link asked for. */
  start: { place: Place | null; order: string | null };
};

type Panel = { at: string; tute: string | null; from?: string; page: TutePage };

/** Giving tutes out class by class, over the shelf they come from. */
export function TuteDesk({ stock, classes, slips, reserved, coverUrls, places, papers, pace, report, printers, jobs, moves, month, today, canEdit, canPlan, start }: Props) {
  const router = useRouter();
  const [, refreshing] = useTransition();
  const refresh = () => refreshing(() => router.refresh());
  const [place, setPlace] = useState<Place | null>(start.place);
  const [panel, setPanel] = useState<Panel | null>(start.order ? { at: `on-${start.order}`, tute: start.order, page: "order" } : null);
  const [over, setOver] = useState<string | null>(null);
  const [busy, setBusy] = useState(0);

  const open = place && "class" in place ? classes.find((c) => c.id === place.class) : undefined;
  const tutes = new Map<string, Tute>(stock.map((r) => [r.tute_id, { ...r, cover: coverUrls[r.tute_id], place: places[r.tute_id], held: reserved[r.tute_id] ?? 0 }]));
  const onHand = (id: string) => tutes.get(id)?.on_hand ?? 0;
  const giving = useGiving({ month, classes, openId: open?.listed && open.tutes.length ? open.id : null, stocked: (id) => onHand(id) - (reserved[id] ?? 0), refresh });

  // An Undo pressed later needs the folders as they are then.
  const live = useRef(classes);
  useEffect(() => {
    live.current = classes;
  });

  const act: TuteDeskState["act"] = async (fn, opts) => {
    setBusy((n) => n + 1);
    const res = await attempt(fn);
    setBusy((n) => n - 1);
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    const said = opts?.say ?? res.message;
    const undo = opts?.undo;
    if (said && undo) undoToast(said, () => void act(() => undo(res.data)));
    else if (said) toast.success(said);
    return true;
  };

  const nameOf = (id: string) => classes.find((c) => c.id === id)?.name ?? "the class";
  const linkOf = (c: string, t: string) => live.current.find((x) => x.id === c)?.tutes.find((x) => x.id === t)?.link;
  const put = (c: string, t: string) => () => assignClassTutesAction({ month, class_ids: [c], tute_ids: [t] });
  const take = (c: string, t: string) => async () => {
    const link = linkOf(c, t);
    return link ? removeClassTuteAction(link) : { ok: true as const };
  };
  const attach: TuteDeskState["attach"] = (c, t) => {
    const name = tutes.get(t)?.name ?? "The tute";
    if (linkOf(c, t)) return void toast(`${name} is in ${nameOf(c)} already`);
    void act(put(c, t), { say: `${name} is in ${nameOf(c)}`, undo: take(c, t) });
  };

  const go: TuteDeskState["go"] = (to) => {
    setPlace(to);
    setPanel(null);
    if (to) requestAnimationFrame(() => document.getElementById("tute-desk")?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  // Escape puts the folder back, unless it belongs to a panel or a box somebody types in.
  const back = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === "Escape" && !e.defaultPrevented && place && !panel && !(e.target instanceof Element && e.target.closest("input, select, textarea, [role=menu], [role=dialog]"))) setPlace(null);
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => back(e);
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);

  const left = (id: string) => onHand(id) - giving.movedOf(id);
  const desk: TuteDeskState = {
    month,
    today,
    canEdit,
    canPlan,
    busy: busy > 0,
    classes,
    hues: hueIds(classes),
    tutes,
    printers,
    jobs,
    papers,
    left,
    free: giving.free,
    need: (id) => Math.max(stillNeeded(classes, id) - giving.movedOf(id), 0),
    act,
    openTute: (at, tute, opts) => setPanel({ at, tute, from: opts?.from, page: opts?.page ?? "main" }),
    closeTute: () => setPanel(null),
    go,
    attach,
    detach: (c, t) => void act(take(c, t), { say: `${tutes.get(t)?.name ?? "The tute"} is out of ${nameOf(c)}`, undo: put(c, t) }),
    later: (c, t, later) => giving.run(c, () => giveTuteLaterAction({ class_id: c, month, tute_id: t, later })),
  };

  const next = open && classes.find((c) => c.id !== open.id && c.listed && givingNow(c).length > 0 && c.waiting > 0);
  const tute = panel?.tute ? tutes.get(panel.tute) : undefined;
  return (
    <TuteDeskContext value={desk}>
      <div className="tt-desk" id="tute-desk">
        <Head paper={place && "paper" in place ? place.paper : null} />
        {classes.length ? (
          <LayoutGroup id="tute-desk">
            <FolderRow openId={open?.id ?? null} small={Boolean(place)} over={over} waiting={giving.waiting} />
            <AnimatePresence mode="popLayout" initial={false}>
              {open && place && "class" in place && (
                <OpenFolder
                  key={`${open.id} ${place.find ?? ""}`}
                  c={open}
                  giving={giving}
                  look={place.find}
                  over={over === open.id}
                  slip={slips.find((s) => s.class_id === open.id && s.month === month && s.day === today)}
                  next={next || undefined}
                  onShelf={() => document.getElementById("shelf")?.scrollIntoView({ behavior: "smooth", block: "center" })}
                />
              )}
              {place && "paper" in place && (
                <motion.div key={place.paper} initial={{ opacity: 0, y: -24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16, transition: { duration: 0.12 } }} transition={SOFT}>
                  {place.paper === "print" && <PrintOrder report={report} pace={pace} />}
                  {place.paper === "slips" && <PastSlips slips={slips} />}
                  {place.paper === "changes" && <StockChanges key={place.tute ?? ""} moves={moves} tute={place.tute} />}
                </motion.div>
              )}
            </AnimatePresence>
          </LayoutGroup>
        ) : (
          <p className="tt-none">
            There are no classes yet. Add them on the <Link href="/admin/class-ops">Classes page</Link>, and each one gets a folder here.
          </p>
        )}
        <Shelf onOver={setOver} />
      </div>
      {panel && (tute || panel.page === "new") && (
        <Pop at={panel.at} label={tute?.name ?? "New tute"} onClose={() => setPanel(null)}>
          {tute ? <TuteCard key={`${panel.at} ${tute.tute_id} ${panel.page}`} t={tute} from={panel.from} start={panel.page} /> : <NewTute classId={open?.id} />}
        </Pop>
      )}
    </TuteDeskContext>
  );
}

/** Folder colours go by name, so a class has the same one on the posting sheet. */
function hueIds(classes: Props["classes"]) {
  const byName = classHues(classes.map((c) => c.name));
  return new Map(classes.map((c) => [c.id, byName.get(c.name) ?? 255]));
}

function Head({ paper }: { paper: string | null }) {
  const { go, jobs, month, today, tutes } = useTuteDesk();
  const toPrint = [...tutes.values()].filter((t) => t.is_active && t.print_now > 0).length;
  const late = jobs.some((j) => isOpen(j) && j.dueDate !== null && j.dueDate < today);
  return (
    <header className="tt-head">
      <div>
        <h1>Tute stock</h1>
        <MonthNav month={month} to={(m) => `/admin/tutes?month=${m}`} />
      </div>
      <div className="tt-head-do">
        <FindBox />
        <button type="button" className="tt-link" aria-pressed={paper === "print"} onClick={() => go(paper === "print" ? null : { paper: "print" })}>
          Print order
          {(toPrint > 0 || late) && <i data-tone={late ? "bad" : undefined}>{late ? "Late" : toPrint}</i>}
        </button>
        <button type="button" className="tt-link" aria-pressed={paper === "slips" || paper === "changes"} onClick={() => go(paper === "slips" || paper === "changes" ? null : { paper: "slips" })}>
          Past slips
        </button>
      </div>
    </header>
  );
}
