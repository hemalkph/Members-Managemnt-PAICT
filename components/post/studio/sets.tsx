"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Folder } from "@/components/paper/folder";
import { SOFT } from "@/components/paper/kit";
import { ChooseFiles } from "@/components/post/desk/lists";
import { MiniSheet } from "@/components/post/label-stage";
import { readLists, saveList, useFileDrop } from "@/components/post/studio/files";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { deletePostLabelSetAction, listPostLabelSetsAction, loadPostLabelSetAction, savePostLabelSetAction } from "@/lib/actions/post-studio";
import { attempt } from "@/lib/core/action-result";
import { addList, countOf, EMPTY_DOC, MAX_LABELS, type LabelDoc, type LabelSetSummary } from "@/lib/post/label-set";
import { shortDate } from "@/lib/post/posting-sheet";
import type { SheetCell, SheetLayout } from "@/lib/post/sheets";
import { and } from "@/lib/post/special";
import "@/components/post/desk/desk.css";
import "@/components/post/sheet/sheet.css";
import "@/components/post/label-desk.css";
import "./studio.css";

const HOME = "/admin/post/studio";
const total = (s: LabelSetSummary) => s.classes.reduce((n, c) => n + c.labels, 0);

/** The front of the Label studio: drop lists to make labels, or open the ones made before. */
export function LabelSets({ layout }: { layout: SheetLayout }) {
  const router = useRouter();
  const [sets, setSets] = useState<LabelSetSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [making, setMaking] = useState(false);

  useEffect(() => {
    let live = true;
    void attempt(listPostLabelSetsAction).then((res) => {
      if (!live) return;
      if (res.ok) setSets(res.data!);
      setError(res.ok ? null : res.error);
    });
    return () => {
      live = false;
    };
  }, [tick]);

  const make = async (doc: LabelDoc) => {
    if (countOf(doc) > MAX_LABELS) {
      setMaking(false);
      return void toast.error(`One set holds up to ${MAX_LABELS.toLocaleString("en")} labels. Add fewer lists at a time.`);
    }
    setMaking(true);
    const id = crypto.randomUUID();
    const res = await attempt(() => savePostLabelSetAction({ id, name: `Labels ${shortDate(new Date().toISOString())}`, doc, rev: 0 }));
    if (res.ok) return router.push(`${HOME}?set=${id}`);
    setMaking(false);
    toast.error(res.error);
  };
  const fromFiles = async (files: File[]) => {
    if (making) return;
    setMaking(true);
    const { lists, bad } = await readLists(files);
    bad.forEach((b) => toast.error(b));
    if (!lists.length) return setMaking(false);
    await make(lists.reduce<LabelDoc>((d, l) => addList(d, l.to, l.rows).doc, { ...EMPTY_DOC, layout }));
  };
  const over = useFileDrop((files) => void fromFiles(files));

  return (
    <div className="space-y-6">
      <PageHeader
        leading={
          <Button asChild size="icon" variant="ghost" aria-label="Back to Speed Post">
            <Link href="/admin/post">
              <ArrowLeftIcon />
            </Link>
          </Button>
        }
        title={<h1 className="text-xl font-medium tracking-tight">Label studio</h1>}
        description="Labels straight from your lists. Nothing here touches Tute stock or a posting round."
      />
      <div className="st-front">
        <section className="ps-b" aria-label="Make labels" aria-busy={making}>
          <div className="ps-obj dk-drop">
            <div className="dk-drop-folder">
              <Folder hue={250} books={[]} over={over || making}>
                {!making && (
                  <motion.span className="dk-sheets" initial={{ y: -40, opacity: 0 }} animate={{ y: over ? -8 : 0, opacity: 1 }} transition={SOFT}>
                    <i />
                    <i />
                    <i />
                  </motion.span>
                )}
              </Folder>
            </div>
          </div>
          <h2>{making ? "Making the labels" : over ? "Let go to make the labels" : "Drop your lists here"}</h2>
          <p className="ps-q">Class lists and the special students together. Each file becomes its own pile of labels.</p>
          {!making && (
            <div className="ps-act">
              <ChooseFiles onFiles={(files) => void fromFiles(files)}>Choose files</ChooseFiles>
              <button
                type="button"
                className="ps-link"
                onClick={() => void make({ ...EMPTY_DOC, layout, classes: [{ tray: 1, name: "Students", special: false, tutes: [], last: 0, rows: [] }] })}
              >
                Type them instead
              </button>
            </div>
          )}
        </section>

        <section aria-label="Saved labels">
          <h2 className="st-head">Saved labels</h2>
          {error ? (
            <p className="ps-bad" role="alert">
              {error}{" "}
              <button type="button" className="ps-link" onClick={() => setTick((t) => t + 1)}>
                Try again
              </button>
            </p>
          ) : !sets ? (
            <Skeleton className="h-40 w-full" />
          ) : sets.length === 0 ? (
            <p className="ps-q">Every set you make is kept here with its list, to print or download again.</p>
          ) : (
            <ul className="ls-card">
              {sets.map((s) => (
                <SetRow key={s.id} set={s} onDeleted={() => setSets((all) => all!.filter((x) => x.id !== s.id))} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/** A small sheet in the colours of the set's piles. */
function Mini({ set }: { set: LabelSetSummary }) {
  const all = total(set);
  // 16 squares shared out by how many labels each class has.
  const piles = set.classes.flatMap((c) => Array<LabelSetSummary["classes"][number]>(Math.max(1, Math.round((c.labels / Math.max(1, all)) * 16))).fill(c)).slice(0, all ? 16 : 0);
  const cells: SheetCell[] = Array.from({ length: 16 }, (_, i) => (piles[i] ? { type: "label", parcelId: String(i), tray: "", code: "", rev: 1 } : null));
  const byId = new Map(piles.map((c, i) => [String(i), { id: String(i), tray: c.tray, special: c.special, slot: i, name: "", address: "", city: "", phone1: null, phone2: null, ref: "", label_rev: 1, code: "", letter: "" }]));
  return <MiniSheet cells={cells} layout={{ cols: 4, rows: 4, orientation: "landscape" }} byId={byId} />;
}

function SetRow({ set, onDeleted }: { set: LabelSetSummary; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const n = total(set);

  const download = async (kind: "xlsx" | "csv") => {
    setBusy(true);
    const res = await attempt(() => loadPostLabelSetAction(set.id));
    if (res.ok) await saveList(res.data!.name, res.data!.doc, kind).catch(() => toast.error("The file could not be made. Try again."));
    else toast.error(res.error);
    setBusy(false);
  };
  const remove = async () => {
    setBusy(true);
    const res = await attempt(() => deletePostLabelSetAction(set.id));
    setBusy(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success(`${set.name} is deleted`);
    onDeleted();
  };

  return (
    <li className="st-set">
      <Link href={`${HOME}?set=${set.id}`} prefetch={false}>
        <Mini set={set} />
        <span className="ls-who">
          <b>{set.name}</b>
          <span>
            {n} {n === 1 ? "label" : "labels"} in {and(set.classes.map((c) => c.name)) || "no class yet"}
          </span>
          <span>
            {shortDate(set.updated_at)}
            {set.by && `, ${set.by}`}
          </span>
        </span>
      </Link>
      {asking ? (
        <span className="st-do" role="group" aria-label={`Delete ${set.name}?`}>
          <span>Delete for good?</span>
          <button type="button" className="ps-bad" disabled={busy} onClick={() => void remove()}>
            Delete
          </button>
          <button type="button" className="ps-link" autoFocus onClick={() => setAsking(false)}>
            Keep
          </button>
        </span>
      ) : (
        <span className="st-do">
          <button type="button" className="ps-link" disabled={busy || !n} onClick={() => void download("xlsx")} aria-label={`Excel list of ${set.name}`}>
            Excel
          </button>
          <button type="button" className="ps-link" disabled={busy || !n} onClick={() => void download("csv")} aria-label={`CSV list of ${set.name}`}>
            CSV
          </button>
          <button type="button" className="ps-link" disabled={busy} onClick={() => setAsking(true)} aria-label={`Delete ${set.name}`}>
            Delete
          </button>
        </span>
      )}
    </li>
  );
}
