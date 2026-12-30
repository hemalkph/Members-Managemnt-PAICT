"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { toast } from "sonner";
import { classHues } from "@/components/paper/folder";
import { undoToast } from "@/components/paper/kit";
import { MenuItem, MenuSwitch, PaperMenu } from "@/components/paper/menu";
import { DeskContext, plural, type Desk, type View } from "@/components/post/desk/context";
import { DeskPaper } from "@/components/post/desk/desk-paper";
import { ClassPage, FolderForm, OldFolders } from "@/components/post/desk/folder-page";
import { Lists } from "@/components/post/desk/lists";
import { SheetNav } from "@/components/post/desk/nav";
import { Questions } from "@/components/post/desk/questions";
import { PickSpecials, SpecialGroup, Specials } from "@/components/post/desk/special";
import { Start } from "@/components/post/desk/start";
import { Student } from "@/components/post/desk/student";
import { OneMore, Students } from "@/components/post/desk/students";
import { useLists } from "@/components/post/desk/use-lists";
import { PageHeader } from "@/components/page-header";
import { Bench, BenchTray } from "@/components/post/sheet/bench";
import { FindParcel } from "@/components/post/sheet/parcel";
import { openPostDraftAction, releasePostAction, removePostRoundAction, restorePostRoundAction, setPostGroupingAction, setPostStockLinkAction } from "@/lib/actions/post";
import { attempt } from "@/lib/core/action-result";
import { monthLabel } from "@/lib/core/month";
import type { PostPreview } from "@/lib/post/contents";
import { deskLines, nextUp, questionsOf, sharedParcels, shortagesOf, SPECIAL, type PostTute } from "@/lib/post/desk";
import type { RoundTab } from "@/lib/post/posting-sheet";
import type { PostDraftRow, PostEarlier, PostOverview, PostSheet } from "@/lib/post/queries";
import "./desk.css";

const WIDE = "(min-width: 1160px)";
const subscribeWide = (cb: () => void) => {
  const m = window.matchMedia(WIDE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

/**
 * This month's sheet before packing starts. Lists land in their class folders, the highlighter sits on what is
 * next, and the bench beside the sheet asks one thing at a time until packing can start.
 */
export function PrepareDesk({
  batches,
  batchId,
  month,
  sheets,
  tabs,
  round,
  overview,
  preview,
  earlier,
  rows,
  tutes,
  canEdit,
  canLinkStock,
}: {
  batches: { id: string; name: string }[];
  batchId: string;
  month: string;
  sheets: PostSheet[];
  /** The month's other rounds. */
  tabs: RoundTab[];
  /** The number this one gets. */
  round: number;
  overview: PostOverview;
  /** Null until this sheet has something on it. */
  preview: PostPreview | null;
  earlier: PostEarlier;
  rows: PostDraftRow[];
  tutes: PostTute[];
  canEdit: boolean;
  canLinkStock: boolean;
}) {
  const router = useRouter();
  const draft = overview.draft?.state === "open" ? overview.draft : null;
  const { cards } = overview;
  // Nobody was sent anything in a cancelled round.
  const before = tabs.filter((t) => !t.cancelled).map((t) => t.no);
  const later = before.length > 0;
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => true);

  // Where the person went by hand, newest last. Empty: the bench follows the highlighter.
  const [trail, setTrail] = useState<View[]>([]);
  const [tray, setTray] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const [saving, setSaving] = useState(0);
  // Answered questions leave the deck at once; the page forgets them when it has read the sheet again.
  const [answered, setAnswered] = useState<Record<string, "saving" | "saved">>({});
  const [refreshing, startRefresh] = useTransition();
  if (!refreshing && Object.values(answered).includes("saved"))
    setAnswered(Object.fromEntries(Object.entries(answered).filter(([, s]) => s === "saving")));
  const refresh = () => startRefresh(() => router.refresh());

  // The sheet opened during this visit, before the page has read it back.
  const opened = useRef<string>(undefined);
  const withDraft: Desk["withDraft"] = async (fn) => {
    let id = draft?.id ?? opened.current;
    if (!id) {
      const res = await openPostDraftAction({ batch_id: batchId, month });
      if (!res.ok) return res;
      id = opened.current = res.data!.id;
    }
    return fn(id);
  };

  const act: Desk["act"] = async (fn, { say = "", undo, question } = {}) => {
    if (question) setAnswered((a) => ({ ...a, [question]: "saving" }));
    else setSaving((n) => n + 1);
    const res = await attempt(fn);
    if (question)
      setAnswered((a) => (res.ok ? { ...a, [question]: "saved" } : Object.fromEntries(Object.entries(a).filter(([k]) => k !== question))));
    else setSaving((n) => n - 1);
    // Also after a refusal, which often means the screen is old.
    refresh();
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    if (undo) undoToast(say, () => void act(undo, { say: "Put back" }));
    else if (say) toast.success(say);
    return true;
  };

  const lists = useLists({ cards, tutes, month, batchId, withDraft, onDone: refresh });
  const { jobs, clear } = lists;
  const allSaved = jobs.length > 0 && jobs.every((j) => j.state === "saved");
  // Leave the ticks up for a moment, then go on to the first question.
  useEffect(() => {
    if (!allSaved || refreshing) return;
    const t = setTimeout(() => {
      clear();
      setTrail([]);
    }, 1100);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clear is new on every render
  }, [allSaved, refreshing]);

  const addLists = (files: File[], card?: string | null) => {
    // Several files on one folder are still for several classes.
    lists.add(files, files.length === 1 || card === SPECIAL ? card : null);
    setTrail([{ kind: "lists" }]);
    if (!wide) setTray(true);
  };

  // Files can be dropped anywhere on the page; on a line they go to that class.
  const onDrag = useEffectEvent((e: DragEvent) => {
    if (!canEdit || !e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    if (e.type === "dragleave") {
      if (!e.relatedTarget) setOver(null);
      return;
    }
    const target = e.target instanceof Element ? (e.target.closest<HTMLElement>("[data-drop]")?.dataset.drop ?? "page") : "page";
    if (e.type === "drop") {
      setOver(null);
      const files = [...e.dataTransfer.files];
      if (files.length) addLists(files, target === "page" ? null : target);
    } else setOver(target);
  });
  useEffect(() => {
    const on = (e: DragEvent) => onDrag(e);
    const kinds = ["dragenter", "dragover", "dragleave", "drop"] as const;
    kinds.forEach((k) => window.addEventListener(k, on));
    return () => kinds.forEach((k) => window.removeEventListener(k, on));
  }, []);

  const hues = useMemo(() => {
    const byName = classHues(cards.map((c) => c.name));
    return new Map(cards.map((c) => [c.id, byName.get(c.name)!]));
  }, [cards]);
  const questions = useMemo(() => questionsOf(rows, preview?.blockers ?? [], cards, month, earlier), [rows, preview, cards, month, earlier]);
  const sent = useMemo(() => new Map(earlier.sent.map((s) => [s.row_id, s])), [earlier]);
  const covered = new Map([...sent].filter(([, s]) => s.covered));
  const asked = questions.filter((q) => !answered[q.id]);
  const lines = deskLines(cards, rows, asked, covered);
  const special = asked.filter((q) => q.cardId === SPECIAL);
  const parcels = preview?.totals.parcels ?? 0;
  const next = nextUp(lines, special.length, parcels);
  const toCheck = lines.reduce((n, l) => n + l.questions.length, special.length);
  const cardOf = new Map(cards.map((c) => [c.id, c]));
  const held = rows.filter((r) => r.hold_reason && !r.removed).length;

  const auto: View = jobs.length || next === "lists" ? { kind: "lists" } : next === "start" ? { kind: "start" } : { kind: "card", id: next };
  const view: View = over ? { kind: "lists" } : (trail.at(-1) ?? auto);
  const go = (v: View | null) => {
    setTrail(v ? [...trail, v] : []);
    if (v && !wide) setTray(true);
  };
  const back = () => setTrail(trail.slice(0, -1));
  /** A line, a tab or the search starts a new trail. */
  const jump = (v: View) => {
    setTrail([v]);
    if (!wide) setTray(true);
  };

  const student = view.kind === "student" ? rows.find((r) => r.id === view.id) : undefined;
  const line = view.kind === "card" ? lines.find((l) => l.card.id === view.id) : undefined;
  const onSpecial = (view.kind === "card" && view.id === SPECIAL) || view.kind === "special-group" || view.kind === "pick";
  const marked = onSpecial || student?.off_list ? SPECIAL : (line?.card.id ?? student?.card_id ?? null);

  const start = async (request_id: string) => {
    const unread = rows.some((r) => !r.address_ok && !r.needs_fix && !r.hold_reason && !r.removed);
    setSaving((n) => n + 1);
    const res = await attempt(() =>
      releasePostAction({ draft_id: draft!.id, revision: preview!.revision, fingerprint: preview!.fingerprint, request_id, confirm: unread }),
    );
    setSaving((n) => n - 1);
    if (!res.ok) {
      toast.error(res.error);
      return refresh();
    }
    toast.success(`${plural(parcels, "parcel")} to pack`);
    router.push(`/admin/post/${res.data!.roundId}`);
  };

  const label =
    next === SPECIAL ? `Special students, ${special.length} to check` : next === "lists" ? `Add the lists${later ? ` for round ${round}` : ""}` : next === "start" ? `Start packing${later ? ` round ${round}` : ""}` : `${cardOf.get(next)?.name}, ${plural(lines.find((l) => l.card.id === next)?.questions.length ?? 0, "question")}`;
  const nextLabel = lines.find((l) => l.card.id === next)?.stage === "tutes" ? `${cardOf.get(next)?.name}, choose the tutes` : label;
  const onAuto = trail.length === 0 || (view.kind === auto.kind && (view.kind !== "card" || (auto.kind === "card" && view.id === auto.id)));

  const own = view.kind === "card" && view.id === SPECIAL ? special : (line?.questions ?? []);
  const benchId = [view.kind, "id" in view ? view.id : "rows" in view ? view.rows.join() : "", own.length > 0].join(":");
  const bench = (
    <Bench id={benchId} wide={wide}>
      {over === SPECIAL && <Specials over onFiles={addLists} />}
      {view.kind === "lists" && over !== SPECIAL && <Lists lists={{ ...lists, add: addLists }} over={Boolean(over)} first={!rows.length} nobody={rows.length > 0 && !parcels && covered.size > 0} />}
      {view.kind === "card" && line && (line.questions.length > 0 && canEdit ? <Questions list={line.questions} /> : <ClassPage key={line.card.id} line={line} onFiles={addLists} />)}
      {view.kind === "card" && view.id === SPECIAL && (special.length > 0 && canEdit ? <Questions list={special} /> : <Specials over={false} onFiles={addLists} />)}
      {view.kind === "special-group" && <SpecialGroup key={view.rows.join()} ids={view.rows} onBack={back} />}
      {view.kind === "pick" && <PickSpecials onDone={() => go({ kind: "card", id: SPECIAL })} onBack={back} />}
      {view.kind === "start" && preview && (
        <Start preview={preview} lines={lines} held={held} shortages={shortagesOf(preview, overview)} onStart={(id) => void start(id)} />
      )}
      {view.kind === "student" && student && <Student key={student.id} row={student} onBack={back} />}
      {view.kind === "students" && <Students key={view.card ?? view.only} card={view.card} only={view.only} onBack={back} />}
      {view.kind === "one-more" && <OneMore onBack={back} />}
      {view.kind === "new-folder" && <FolderForm onDone={back} />}
      {view.kind === "folders" && <OldFolders onBack={back} />}
      {!onAuto && !over && !jobs.length && canEdit && (
        <p className="dk-next">
          <button type="button" onClick={() => go(null)}>
            Next, <b>{nextLabel}</b>
          </button>
        </p>
      )}
    </Bench>
  );

  const desk: Desk = { batchId, month, round, before, sent, cards, hues, rows, tutes, canEdit, busy: saving > 0, withDraft, act, open: go };
  const base = `/admin/post?batch=${batchId}&month=${month}`;

  return (
    <DeskContext value={desk}>
      <div className="space-y-6">
        <PageHeader
          title={
            <div>
              <h1 className="text-xl font-medium tracking-tight">Speed Post</h1>
              <SheetNav batches={batches} batchId={batchId} month={month} sheets={sheets} studio={canEdit} />
            </div>
          }
          actions={
            <FindParcel
              parcels={rows.map((r) => ({ id: r.id, code: "", name: r.display_name, city: r.city, phone1: r.phone1, phone2: r.phone2, ref: r.source.description }))}
              placeholder="Find a student or parcel"
              everywhere
              onPick={(id) => jump({ kind: "student", id })}
            />
          }
        />
        <div className="ps-desk">
          <section aria-label="Posting sheet">
            <DeskPaper
              tabs={[...tabs, { id: "draft", no: round, href: `${base}&sheet=draft`, says: toCheck ? `${toCheck} to check` : next === "start" ? "Ready to pack" : "Getting ready" }]}
              month={monthLabel(month, "short")}
              lines={lines}
              marked={marked}
              over={over}
              arrived={new Map(jobs.flatMap((j) => (j.state === "saved" && j.cardId ? [[j.cardId, j.students] as [string, number]] : [])))}
              toCheckSpecial={special.length}
              shared={sharedParcels(rows, cardOf, month)}
              oneMore={rows.length > 0 || later}
              parcels={parcels}
              toCheck={toCheck}
              start={next === "start" && canEdit ? () => jump({ kind: "start" }) : null}
              onOpen={(id) => jump({ kind: "card", id })}
              onShared={() => jump({ kind: "students", only: "different" })}
              onOneMore={() => jump({ kind: "one-more" })}
              corner={
                <>
                  {rows.length > 0 && (
                    <button type="button" onClick={() => jump({ kind: "students" })}>
                      Students
                    </button>
                  )}
                  {parcels > 0 && (
                    <Link href={`${base}&sheet=labels`} className="dk-corner-link">
                      Labels
                    </Link>
                  )}
                  {canEdit && (
                    <PaperMenu label="More">
                      <MenuItem onSelect={() => jump({ kind: "lists" })}>Add more lists</MenuItem>
                      <MenuItem onSelect={() => jump({ kind: "card", id: SPECIAL })}>Special students</MenuItem>
                      <MenuItem onSelect={() => jump({ kind: "one-more" })}>One more parcel</MenuItem>
                      <MenuItem onSelect={() => jump({ kind: "new-folder" })}>New class folder</MenuItem>
                      {cards.some((c) => c.archived) && <MenuItem onSelect={() => jump({ kind: "folders" })}>Folders put away</MenuItem>}
                      <DropdownMenu.Separator />
                      {draft && (
                        <MenuSwitch
                          checked={draft.grouping === "card"}
                          note="Off: the same tutes go in one pile"
                          onCheckedChange={(on) =>
                            void act(() => setPostGroupingAction({ draft_id: draft.id, grouping: on ? "card" : "contents" }), {
                              say: on ? "Each class has its own pile" : "The same tutes go in one pile",
                            })
                          }
                        >
                          A pile for each class
                        </MenuSwitch>
                      )}
                      {canLinkStock && (
                        <MenuSwitch
                          checked={overview.uses_stock}
                          note="Copies are taken out as parcels are packed"
                          onCheckedChange={(on) => void act(() => setPostStockLinkAction(on), { say: on ? "Copies come from Tute stock" : "Tute stock is left alone" })}
                        >
                          Take copies from Tute stock
                        </MenuSwitch>
                      )}
                      {draft?.kind === "top_up" && (
                        <MenuItem
                          onSelect={async () => {
                            const input = { draft_id: draft.id };
                            if (!(await act(() => removePostRoundAction(input), { say: `Round ${round} is removed`, undo: () => restorePostRoundAction(input) }))) return;
                            opened.current = undefined;
                            router.push(base);
                          }}
                        >
                          Remove round {round}
                        </MenuItem>
                      )}
                    </PaperMenu>
                  )}
                </>
              }
            />
          </section>
          {wide && (
            <section className="ps-bench" aria-label="What to do now">
              {bench}
            </section>
          )}
        </div>
        {!wide && (canEdit || rows.length > 0) && (
          <button
            type="button"
            className="ps-chip"
            onClick={() => {
              setTrail([]);
              setTray(true);
            }}
          >
            <b>{nextLabel}</b>
          </button>
        )}
        {!wide && (
          <BenchTray open={tray} onClose={() => setTray(false)}>
            {bench}
          </BenchTray>
        )}
      </div>
    </DeskContext>
  );
}
