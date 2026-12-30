"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowLeftIcon, PrinterIcon, Undo2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ChooseFiles } from "@/components/post/desk/lists";
import { LabelForm, type LabelValues, type OwnLabels } from "@/components/post/label-editor";
import type { StudioLabel } from "@/components/post/label-sheet";
import { pileHue } from "@/components/post/label-stage";
import { FitNote, LabelStudio, PrintTip, type StudioContext } from "@/components/post/label-studio";
import { ReceiverOrSender } from "@/components/post/sender-sheet";
import { Bench } from "@/components/post/sheet/bench";
import { readLists, saveFile, saveList, useFileDrop } from "@/components/post/studio/files";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { loadPostLabelSetAction, savePostLabelSetAction } from "@/lib/actions/post-studio";
import { attempt } from "@/lib/core/action-result";
import { trayCode } from "@/lib/post/contents";
import {
  addList,
  addRow,
  allTutes,
  changeClass,
  changeRow,
  countOf,
  labelsOf,
  MAX_LABELS,
  messageOf,
  readTutes,
  removeRows,
  rowId,
  setTutes,
  titleOf,
  tutesOf,
  type LabelClass,
  type LabelDoc,
  type LabelSet,
} from "@/lib/post/label-set";
import type { PostLabelLayout } from "@/lib/post/queries";
import { shortDate } from "@/lib/post/posting-sheet";
import { slotCode } from "@/lib/post/sheets";
import "@/components/post/desk/desk.css";
import "./studio.css";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const hueOf = (c: Pick<LabelClass, "tray" | "special">) => ({ "--h": pileHue(c.tray, c.special) }) as CSSProperties;

/** Opens one saved set. */
export function Studio({ id, layouts }: { id: string; layouts: PostLabelLayout[] }) {
  const [set, setSet] = useState<LabelSet | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void attempt(() => loadPostLabelSetAction(id)).then((res) => {
      if (!live) return;
      if (res.ok) setSet(res.data!);
      else setError(res.error);
    });
    return () => {
      live = false;
    };
  }, [id]);
  if (error)
    return (
      <EmptyState
        icon={PrinterIcon}
        title="These labels could not open"
        description={error}
        action={
          <Link href="/admin/post/studio" className="ps-ghost">
            All saved labels
          </Link>
        }
      />
    );
  if (!set) return <Skeleton className="h-96 w-full" />;
  return <Editor set={set} layouts={layouts} />;
}

/** Saves by itself a moment after the last change, one save at a time. */
function useAutosave(set: LabelSet, name: string, doc: LabelDoc) {
  const [kept, setKept] = useState({ name: set.name, doc: set.doc });
  const [failed, setFailed] = useState(false);
  const now = useRef(kept);
  const last = useRef({ ...kept, rev: set.rev });
  const busy = useRef(false);

  const save = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    let ok = true;
    while (ok && (now.current.doc !== last.current.doc || now.current.name !== last.current.name)) {
      const next = now.current;
      const res = await attempt(() => savePostLabelSetAction({ id: set.id, rev: last.current.rev, ...next }));
      ok = res.ok;
      if (res.ok) {
        last.current = { ...next, rev: res.data!.rev };
        setKept(next);
      } else toast.error(res.error, { id: "label-set" });
    }
    busy.current = false;
    setFailed(!ok);
  }, [set.id]);

  useEffect(() => {
    now.current = { name, doc };
    const t = setTimeout(() => void save(), 700);
    return () => clearTimeout(t);
  }, [name, doc, save]);
  // Leaving the page saves what is still waiting.
  useEffect(() => () => void save(), [save]);

  const saved = kept.name === name && kept.doc === doc;
  useEffect(() => {
    if (saved) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [saved]);

  return { saved, failed: failed && !saved, save };
}

function Editor({ set, layouts }: { set: LabelSet; layouts: PostLabelLayout[] }) {
  const router = useRouter();
  const [name, setName] = useState(set.name);
  const [{ doc, past }, setHistory] = useState<{ doc: LabelDoc; past: LabelDoc[] }>({ doc: set.doc, past: [] });
  /** The class that is open. Its labels are the ones on the sheets; none open shows them all. */
  const [open, setOpen] = useState<number | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [typing, setTyping] = useState(false);
  const [reading, setReading] = useState(false);
  const { saved, failed, save } = useAutosave(set, name, doc);

  const change = (next: (d: LabelDoc) => LabelDoc) => setHistory((h) => ({ doc: next(h.doc), past: [...h.past.slice(-49), h.doc] }));
  // The design and approved fits are not steps to undo.
  const quietly = (next: (d: LabelDoc) => Partial<LabelDoc>) => setHistory((h) => ({ ...h, doc: { ...h.doc, ...next(h.doc) } }));
  const undo = () => setHistory((h) => (h.past.length ? { doc: { ...h.past.at(-1)!, layout: h.doc.layout, fits: h.doc.fits }, past: h.past.slice(0, -1) } : h));
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key.toLowerCase() !== "z" || !(e.metaKey || e.ctrlKey) || e.shiftKey || (e.target as HTMLElement).closest("input, textarea")) return;
    e.preventDefault();
    undo();
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  // Reading a file takes a moment, and labels may be changed meanwhile.
  const latest = useRef(doc);
  useEffect(() => {
    latest.current = doc;
  }, [doc]);
  const addFiles = async (files: File[]) => {
    setReading(true);
    const { lists, bad } = await readLists(files);
    setReading(false);
    bad.forEach((b) => toast.error(b));
    let next = latest.current;
    const said = lists.map(({ to, rows }) => {
      const res = addList(next, to, rows);
      next = res.doc;
      return `${to.name}: ${plural(res.added, "label")} added${res.here ? `, ${res.here} already here` : ""}`;
    });
    if (countOf(next) > MAX_LABELS) return void toast.error(`One set holds up to ${MAX_LABELS.toLocaleString("en")} labels. Put the rest in a new set.`);
    if (JSON.stringify(next.classes) !== JSON.stringify(latest.current.classes)) change(() => next);
    said.forEach((t) => toast.success(t));
  };
  const over = useFileDrop((files) => void addFiles(files));

  const current = doc.classes.find((c) => c.tray === open);
  const labels = useMemo(() => labelsOf(doc, current?.tray), [doc, current?.tray]);
  const count = countOf(doc);
  const used = allTutes(doc);
  // An undo can take a ticked student away.
  const ticks = new Set(current?.rows.map((r) => rowId(current.tray, r.slot)).filter((id) => ticked.has(id)));
  const go = (tray: number | null) => {
    setOpen(tray);
    setTicked(new Set());
    setTyping(false);
  };

  const valuesToRow = (v: LabelValues) => ({
    name: v.name.trim(),
    address: v.address.trim(),
    city: v.city.trim(),
    phone1: v.phone1.trim() || null,
    phone2: v.phone2.trim() || null,
    ref: v.ref.trim(),
  });
  const tutesFor = (ids: Set<string>) => {
    const all = doc.classes.flatMap((c) => c.rows.filter((r) => ids.has(rowId(c.tray, r.slot))).map((r) => tutesOf(c, r)));
    const lower = all.map((list) => list.map((t) => t.toLowerCase()));
    return (all[0] ?? []).filter((t) => lower.every((l) => l.includes(t.toLowerCase())));
  };
  const own: OwnLabels = {
    save: (label, v) => {
      change((d) => changeRow(d, label.id, valuesToRow(v)));
      return true;
    },
    approve: (key) => quietly((d) => ({ fits: [...new Set([...d.fits, key])] })),
    layout: (layout) => quietly(() => ({ layout })),
    more: (label) => {
      const ids = new Set([label.id]);
      return (
        <div className="ls-home st-more">
          <Tutes title="Tutes for this student" have={tutesFor(ids)} used={used} onSet={(t, on) => change((d) => setTutes(d, { ids }, t, on))} />
          <button type="button" className="ps-link st-out" onClick={() => change((d) => removeRows(d, ids))}>
            Take this label out
          </button>
        </div>
      );
    },
  };

  const status = failed ? null : reading ? "Reading the lists" : saved ? "Saved" : "Saving";
  const classes = doc.classes.length ? (
    <ul className="ls-card">
      {doc.classes.map((c) => (
        <li key={c.tray}>
          <button type="button" className="ls-row st-row" onClick={() => go(c.tray)}>
            <span className="ls-pile" style={hueOf(c)}>
              {trayCode(1, c.tray)}
            </span>
            <span className="ls-who">
              <b>{c.name}</b>
              <span>{tuteLine(c)}</span>
            </span>
            <span className="ps-n">{c.rows.length}</span>
          </button>
        </li>
      ))}
    </ul>
  ) : (
    <p className="ps-q">No lists here yet. Drop them anywhere on this page.</p>
  );

  return (
    <div className="space-y-5 pb-6">
      <PageHeader
        leading={
          <Button asChild size="icon" variant="ghost" aria-label="All saved labels">
            <Link href="/admin/post/studio">
              <ArrowLeftIcon />
            </Link>
          </Button>
        }
        title={
          <h1 className="text-xl font-medium tracking-tight">
            <NameField key={name} value={name} label="Name of these labels" onSave={setName} />
          </h1>
        }
        description={
          <span role="status">
            {plural(count, "label")}.{" "}
            {status ?? (
              <span className="ps-bad">
                Not saved.{" "}
                <button type="button" className="ps-link" onClick={() => void save()}>
                  Try again
                </button>
              </span>
            )}
          </span>
        }
        actions={
          <>
            <button type="button" className="ps-ghost" disabled={!past.length} onClick={undo}>
              <Undo2Icon className="size-4" aria-hidden /> Undo
            </button>
            <ChooseFiles className="ps-ghost" onFiles={(files) => void addFiles(files)}>
              {over ? "Let go to add them" : "Add lists"}
            </ChooseFiles>
          </>
        }
      />

      <ReceiverOrSender parcels={count} canEdit>
        <LabelStudio
          stage="set"
          labels={labels}
          choice={String(current?.tray ?? "all")}
          own={own}
          layouts={layouts}
          fits={doc.fits}
          canEdit
          initialLayout={doc.layout}
          onChanged={() => router.refresh()}
        >
          {(ctx) => (
            <Bench id={typing && current ? "new" : String(current?.tray ?? "all")} wide>
              {!current ? (
                <div className="ls-home">
                  {classes}
                  {ctx.designs}
                  {used.length > 0 && (
                    <label className="ls-book">
                      <Checkbox checked={doc.tutesOnLabel} onCheckedChange={(on) => change((d) => ({ ...d, tutesOnLabel: on === true }))} />
                      Write the tutes on the labels
                    </label>
                  )}
                  <Out ctx={ctx} labels={labels} classes={doc.classes} onList={(kind) => saveList(name, doc, kind)} />
                </div>
              ) : typing ? (
                <div className="ls-panel">
                  <button type="button" className="ps-link ls-back" onClick={() => setTyping(false)}>
                    <ArrowLeftIcon className="size-4" /> Back
                  </button>
                  <h2>New student in {current.name}</h2>
                  {/* A new key gives an empty form, ready for the next student. */}
                  <div key={current.last} ref={focusFirst}>
                    <LabelForm
                      label={blank(current)}
                      stage="set"
                      layout={ctx.layout}
                      fit={undefined}
                      approved={false}
                      fitKeyFor={async () => ""}
                      own={{
                        ...own,
                        save: (_, v) => {
                          if (count >= MAX_LABELS) toast.error(`One set holds up to ${MAX_LABELS.toLocaleString("en")} labels.`);
                          else change((d) => addRow(d, current.tray, valuesToRow(v)));
                          return false;
                        },
                      }}
                      canEdit
                      onClose={() => setTyping(false)}
                      onSaved={() => {}}
                    />
                  </div>
                </div>
              ) : (
                <div className="ls-home">
                  <div className="ls-panel">
                    <button type="button" className="ps-link ls-back" onClick={() => go(null)}>
                      <ArrowLeftIcon className="size-4" /> All classes
                    </button>
                    <h2 className="st-class">
                      <span className="ls-pile" style={hueOf(current)}>
                        {trayCode(1, current.tray)}
                      </span>
                      <NameField key={`${current.tray} ${current.name}`} value={current.name} label="Name of this class" onSave={(n) => change((d) => changeClass(d, current.tray, { name: n }))} />
                    </h2>
                  </div>
                  <Tutes
                    key={ticks.size ? "some" : "class"}
                    title={ticks.size ? `Tutes for the ${plural(ticks.size, "student")} you ticked` : `Tutes for everyone in ${current.name}`}
                    have={ticks.size ? tutesFor(ticks) : current.tutes}
                    used={used}
                    onSet={(t, on) => change((d) => setTutes(d, ticks.size ? { ids: ticks } : { tray: current.tray }, t, on))}
                  />
                  <Students
                    key={current.tray}
                    of={current}
                    ticks={ticks}
                    onTick={setTicked}
                    onOpen={(id) => ctx.openLabel(labels.find((l) => l.id === id)!)}
                    onNew={() => setTyping(true)}
                    onRemove={() => change((d) => removeRows(d, ticks))}
                  />
                  <Out ctx={ctx} labels={labels} classes={[current]} onList={(kind) => saveList(`${name} ${current.name}`, doc, kind, current.tray)}>
                    <button
                      type="button"
                      className="ps-link st-out"
                      onClick={() => {
                        change((d) => ({ ...d, classes: d.classes.filter((c) => c.tray !== current.tray) }));
                        go(null);
                      }}
                    >
                      Remove this class
                    </button>
                  </Out>
                </div>
              )}
            </Bench>
          )}
        </LabelStudio>
      </ReceiverOrSender>
    </div>
  );
}

const focusFirst = (el: HTMLElement | null) => el?.querySelector<HTMLElement>("input, textarea")?.focus();

const blank = (c: LabelClass): StudioLabel => {
  const letter = trayCode(1, c.tray);
  return { id: "new", tray: c.tray, slot: c.last + 1, special: c.special, name: "", address: "", city: "", phone1: null, phone2: null, ref: "", label_rev: 1, letter, code: slotCode(letter, c.last + 1) };
};

/** What a class gets, in one line of the list. */
function tuteLine(c: LabelClass) {
  const extra = c.rows.filter((r) => r.add?.length || r.skip?.length).length;
  const own = extra ? `${plural(extra, "student")} with their own` : "";
  return [c.tutes.join(", "), own].filter(Boolean).join(", ") || "No tutes yet";
}

/** A name that is changed where it stands. */
function NameField({ value, label, onSave }: { value: string; label: string; onSave: (name: string) => void }) {
  const [text, setText] = useState(value);
  const done = () => {
    const next = text.replace(/\s+/g, " ").trim();
    if (next && next !== value) onSave(next);
    else setText(value);
  };
  return (
    <input
      className="st-name"
      value={text}
      maxLength={80}
      aria-label={label}
      autoComplete="off"
      onChange={(e) => setText(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setText(value);
      }}
    />
  );
}

/** Type a tute, or tap one that was typed before. */
function Tutes({ title, have, used, onSet }: { title: string; have: string[]; used: string[]; onSet: (tutes: string[], on: boolean) => void }) {
  const [text, setText] = useState("");
  const others = used.filter((t) => !have.some((h) => h.toLowerCase() === t.toLowerCase()));
  const add = () => {
    const tutes = readTutes(text);
    if (tutes.length) onSet(tutes, true);
    setText("");
  };
  return (
    <section className="st-tutes" aria-label={title}>
      <h3>{title}</h3>
      {have.length > 0 && (
        <ul>
          {have.map((t) => (
            <li key={t} data-on>
              {t}
              <button type="button" aria-label={`Take ${t} off`} onClick={() => onSet([t], false)}>
                <XIcon className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        className="ps-field"
        value={text}
        placeholder="Type a tute and press Enter"
        aria-label={`Add a tute. ${title}`}
        autoComplete="off"
        onChange={(e) => setText(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => e.key === "Enter" && add()}
      />
      {others.length > 0 && (
        <ul aria-label="Used before">
          {others.map((t) => (
            <li key={t}>
              <button type="button" onClick={() => onSet([t], true)}>
                Add {t}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Students({
  of,
  ticks,
  onTick,
  onOpen,
  onNew,
  onRemove,
}: {
  of: LabelClass;
  ticks: Set<string>;
  onTick: (ids: ReadonlySet<string>) => void;
  onOpen: (id: string) => void;
  onNew: () => void;
  onRemove: () => void;
}) {
  const [text, setText] = useState("");
  const q = text.trim().toLowerCase();
  const letter = trayCode(1, of.tray);
  const rows = of.rows.map((r) => ({ ...r, id: rowId(of.tray, r.slot), code: slotCode(letter, r.slot) }));
  const shown = q ? rows.filter((r) => [r.name, r.code, r.ref, r.city, r.phone1, r.phone2, ...tutesOf(of, r)].some((v) => v?.toLowerCase().includes(q))) : rows;
  const all = shown.length > 0 && shown.every((r) => ticks.has(r.id));
  const tick = (ids: string[], on: boolean) => onTick(new Set(on ? [...ticks, ...ids] : [...ticks].filter((id) => !ids.includes(id))));

  return (
    <section className="st-students" aria-label="Students">
      {rows.length > 6 && <input className="ps-field" value={text} placeholder="Find by name, note or city" aria-label="Find students" autoComplete="off" onChange={(e) => setText(e.target.value)} />}
      <div className="st-bar">
        {shown.length > 0 && (
          <label>
            <Checkbox checked={all} onCheckedChange={(on) => tick(shown.map((r) => r.id), on === true)} />
            {q ? `Tick the ${shown.length} found` : "Tick everyone"}
          </label>
        )}
        {q && !shown.length && <span className="ps-q">Nobody found</span>}
        {ticks.size > 0 ? (
          <button type="button" className="ps-link st-out" onClick={onRemove}>
            Take {plural(ticks.size, "label")} out
          </button>
        ) : (
          <button type="button" className="ps-link" onClick={onNew}>
            Add a student
          </button>
        )}
      </div>
      {shown.length > 0 && (
        <ul className="ls-card">
          {shown.map((r) => (
            <li key={r.id}>
              <Checkbox checked={ticks.has(r.id)} aria-label={`Tick ${r.name}`} onCheckedChange={(on) => tick([r.id], on === true)} />
              <button type="button" onClick={() => onOpen(r.id)}>
                <span className="ls-who">
                  <b>{r.name}</b>
                  <span>
                    {[r.code, r.ref].filter(Boolean).join(", ")}
                    {(r.add?.length || r.skip?.length) && <em>{tutesOf(of, r).join(", ") || "No tutes"}</em>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const today = () => shortDate(new Date().toISOString());

/** Everything that leaves the studio: the printed sheets, the PDFs with their message, and the list. */
function Out({
  ctx,
  labels,
  classes,
  onList,
  children,
}: {
  ctx: StudioContext;
  labels: StudioLabel[];
  classes: LabelClass[];
  onList: (kind: "xlsx" | "csv") => Promise<void>;
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  /** Which PDF is being made, from 1. */
  const [making, setMaking] = useState(0);
  const filled = classes.filter((c) => c.rows.length > 0);
  const pdfs = async () => {
    setBusy(true);
    try {
      for (const [i, c] of filled.entries()) {
        setMaking(i + 1);
        const title = titleOf(c, today());
        saveFile(title, "pdf", await ctx.pdf(c.tray, title));
      }
    } catch {
      toast.error("The PDF could not be made. Choose Print, then Save as PDF in the print window.");
    }
    setMaking(0);
    setBusy(false);
  };
  const copy = () => {
    const none = filled.flatMap((c) => c.rows.filter((r) => !tutesOf(c, r).length)).length;
    navigator.clipboard.writeText(messageOf(filled, today())).then(
      () => (none ? toast.warning(`Message copied, but ${plural(none, "student")} ${none === 1 ? "has" : "have"} no tutes yet.`) : toast.success("Message copied. Paste it in WhatsApp.")),
      () => toast.error("The browser did not allow copying."),
    );
  };
  const bare = labels.filter((l) => !l.address.trim());
  const list = async (kind: "xlsx" | "csv") => {
    setBusy(true);
    await onList(kind).catch(() => toast.error("The file could not be made. Try again."));
    setBusy(false);
  };
  return (
    <>
      <FitNote ctx={ctx} canEdit />
      {bare.length > 0 && (
        <div className="ls-misfits" role="status">
          <p>{bare.length === 1 ? "1 student has" : `${bare.length} students have`} no address.</p>
          {bare.slice(0, 12).map((l) => (
            <button key={l.id} type="button" onClick={() => ctx.openLabel(l)}>
              {l.code}
            </button>
          ))}
          {bare.length > 12 && <span className="ps-q">and {bare.length - 12} more</span>}
        </div>
      )}
      <div className="ls-act">
        {ctx.problems.length > 0 ? (
          <button type="button" className="ps-pill" onClick={() => ctx.openLabel(ctx.problems[0])}>
            Fix {plural(ctx.problems.length, "label")}
          </button>
        ) : (
          <button type="button" className="ps-pill min-w-32" disabled={!ctx.ready} onClick={ctx.print}>
            {labels.length ? `Print ${plural(labels.length, "label")}` : "Print labels"}
          </button>
        )}
        <button type="button" className="ps-ghost" disabled={busy || !ctx.ready} onClick={() => void pdfs()}>
          {making ? `Making PDF ${making} of ${filled.length}` : filled.length > 1 ? "PDF for each class" : "PDF"}
        </button>
        <button type="button" className="ps-ghost" disabled={!labels.length} onClick={copy}>
          Copy message
        </button>
        <button type="button" className="ps-ghost" disabled={busy || !labels.length} onClick={() => void list("xlsx")}>
          Excel list
        </button>
        <button type="button" className="ps-ghost" disabled={busy || !labels.length} onClick={() => void list("csv")}>
          CSV list
        </button>
      </div>
      {labels.length > 0 && (
        <>
          <p className="ls-tip">{plural(ctx.sheets, "sheet")} of A4 paper.{filled.length > 1 && " The browser may ask once to allow more than one PDF."}</p>
          <PrintTip layout={ctx.layout} />
        </>
      )}
      <div className="ls-act">
        <button type="button" className="ps-link" onClick={ctx.openPaper}>
          Paper and order
        </button>
        {children}
      </div>
    </>
  );
}
