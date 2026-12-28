"use client";

import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { CheckIcon, ChevronLeftIcon } from "lucide-react";
import { Booklet } from "@/components/paper/kit";
import { useTuteDesk, type Tute, type TutePage } from "@/components/tutes/desk/context";
import { CoverPhoto } from "@/components/tutes/desk/cover";
import { Field, Step } from "@/components/tutes/desk/parts";
import {
  countTuteAction,
  damagedTuteAction,
  deleteTuteAction,
  orderTutesAction,
  receivePrintJobAction,
  receiveTuteAction,
  saveTuteAction,
  setPrintJobStatusAction,
  setTuteCoverAction,
  setTutePlaceAction,
  updatePrintJobAction,
} from "@/lib/actions/tutes";
import { attempt, type ActionResult } from "@/lib/core/action-result";
import { plural } from "@/lib/class-desk/todos";
import { formatDate } from "@/lib/core/format";
import { monthLabel, shiftMonth } from "@/lib/core/month";
import { uploadTuteCover } from "@/lib/tutes/cover-image";
import { addDaysISO, defaultPrinterIdFor, needSource, orderBreakdown } from "@/lib/tutes/helpers";
import type { TutePrintJob } from "@/lib/tutes/queries";

const copies = (n: number) => plural(n, "copy", "copies");
export const isOpen = (j: TutePrintJob) => j.status === "planned" || j.status === "printing";
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => (text(f, k) === "" ? null : Number(text(f, k)));

/** Uploads a cover and puts it on the tute. */
async function saveCover(tute_id: string, file: File): Promise<ActionResult> {
  const up = await uploadTuteCover(tute_id, file).catch(() => null);
  if (!up) return { ok: false, error: "No connection. Try the photo again in a moment." };
  return up.ok ? setTuteCoverAction({ tute_id, path: up.path }) : up;
}

/** Undo for an order: every line of it is cancelled. */
export async function cancelOrders(ids: string[] = []): Promise<ActionResult> {
  for (const id of ids) {
    const res = await attempt(() => setPrintJobStatusAction({ id, status: "cancelled" }));
    if (!res.ok) return res;
  }
  return { ok: true, message: "The order is cancelled" };
}

/** What is inside the small panel of one tute. */
export function TuteCard({ t, from, start }: { t: Tute; from?: string; start: TutePage }) {
  const [page, setPage] = useState<TutePage>(start);
  const { left, tutes } = useTuteDesk();
  if (page === "main") return <Main t={t} from={from} to={setPage} />;
  const [name, id] = page.split(":");
  const back = start === "main" ? () => setPage("main") : undefined;
  return (
    <>
      <p className="tt-back">
        {back && (
          <button type="button" aria-label="Back" onClick={back}>
            <ChevronLeftIcon className="size-4" />
          </button>
        )}
        <Booklet code={t.code} name={t.name} cover={t.cover} width={22} plain />
        <b>{t.name}</b>
        <span className="ps-n">{t.status === "not_counted" ? "" : left(t.tute_id)}</span>
      </p>
      {name === "came" && <Came t={t} to={setPage} />}
      {name === "job" && <JobCame id={id} />}
      {name === "edit" && <JobEdit id={id} />}
      {name === "order" && <Order t={t} />}
      {name === "damaged" && <Damaged t={t} />}
      {name === "classes" && <Classes t={t} />}
      {name === "details" && <Details t={tutes.get(t.tute_id) ?? t} />}
    </>
  );
}

function Main({ t, from, to }: { t: Tute; from?: string; to: (page: TutePage) => void }) {
  const { act, busy, canEdit, canPlan, classes, closeTute, detach, go, jobs, later, left, month } = useTuteDesk();
  const now = left(t.tute_id);
  const [n, setN] = useState(now);
  const counted = t.status !== "not_counted";
  const c = classes.find((x) => x.id === from);
  const link = c?.tutes.find((x) => x.id === t.tute_id);
  const coming = jobs.filter((j) => j.tuteId === t.tute_id && isOpen(j));
  const next = monthLabel(shiftMonth(month, 1), "short");
  const count = () => {
    const put = (counted: number) => countTuteAction({ tute_id: t.tute_id, counted, note: "" });
    void act(() => put(n), { say: `${t.name} is now ${n}`, undo: counted ? () => put(now) : undefined }).then((ok) => ok && closeTute());
  };
  return (
    <>
      <div className="tt-who">
        <Booklet code={t.code} name={t.name} cover={t.cover} width={46} />
        <div>
          <h3>{t.name}</h3>
          <p>
            {counted ? `${copies(now)} on the shelf` : "Not counted yet"}
            {t.place && `, place ${t.place.shelf}${t.place.slot ? ` ${t.place.slot}` : ""}`}
          </p>
          {t.held > 0 && <p>{t.held} of them kept for Speed Post</p>}
          {t.paper_ready && <p>The PDF is in the Paper Library</p>}
        </div>
      </div>
      {canEdit && t.is_active && (
        <div className="tt-count">
          <Step value={n} label="Copies on the shelf" onChange={setN} />
          <button type="button" className="ps-pill" disabled={busy || (counted && n === now)} onClick={count}>
            Save count
          </button>
        </div>
      )}
      {(t.classes.length > 0 || t.need_next > 0) && (
        <dl className="tt-need">
          {t.classes.map((x) => (
            <div key={x.id} title={`From ${needSource(x)}`}>
              <dt>{x.name}</dt>
              <dd className="ps-n">
                {x.given} of {x.uploaded ? "" : "about "}
                {x.expected} given
              </dd>
            </div>
          ))}
          {t.need_next > 0 && (
            <div title={t.classes_next.map((x) => `${x.name}: ${x.expected}`).join("\n")}>
              <dt>All classes in {next}</dt>
              <dd className="ps-n">about {t.need_next}</dd>
            </div>
          )}
        </dl>
      )}
      <div className="tt-rows">
        {canEdit && t.is_active && (
          <>
            <button type="button" onClick={() => to(coming.length === 1 ? `job:${coming[0].id}` : "came")}>
              New copies came
              {coming.length > 0 && <small>{t.in_print} ordered</small>}
            </button>
            <button type="button" onClick={() => to("order")}>
              Order from the printer
              {t.print_now > 0 && <small>{t.print_now} needed</small>}
            </button>
          </>
        )}
        {c && link && canEdit && (
          <button
            type="button"
            onClick={() => {
              later(c.id, t.tute_id, !link.later);
              closeTute();
            }}
          >
            {link.later ? "Start giving it" : "Give it later"}
          </button>
        )}
        {c && link && canPlan && link.given === 0 && link.owed === 0 && (
          <button
            type="button"
            onClick={() => {
              detach(c.id, t.tute_id);
              closeTute();
            }}
          >
            Take out of {c.name}
          </button>
        )}
        {!c && canPlan && t.is_active && (
          <button type="button" onClick={() => to("classes")}>
            Put in a class
          </button>
        )}
        {canEdit && (
          <>
            {t.is_active && counted && now > 0 && (
              <button type="button" onClick={() => to("damaged")}>
                Damaged copies
              </button>
            )}
            <button type="button" onClick={() => to("details")}>
              Name, cover and place
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            closeTute();
            go({ paper: "changes", tute: t.tute_id });
          }}
        >
          Every change
        </button>
      </div>
    </>
  );
}

/** Several orders are open, or none: which copies are these? */
function Came({ t, to }: { t: Tute; to: (page: TutePage) => void }) {
  const { act, busy, closeTute, jobs, printers } = useTuteDesk();
  const [n, setN] = useState(100);
  const [cost, setCost] = useState("");
  const open = jobs.filter((j) => j.tuteId === t.tute_id && isOpen(j));
  return (
    <>
      {open.length > 0 && (
        <div className="tt-rows">
          {open.map((j) => (
            <button key={j.id} type="button" onClick={() => to(`job:${j.id}`)}>
              {j.qty - j.receivedQty} from {printers.find((p) => p.id === j.printerId)?.name ?? "the printer"}
              <small>ordered {formatDate(j.createdAt)}</small>
            </button>
          ))}
        </div>
      )}
      <Form
        busy={busy || !n}
        send={`Add ${n}`}
        onSend={() => act(() => receiveTuteAction({ tute_id: t.tute_id, qty: n, cost: cost === "" ? null : Number(cost) })).then((ok) => ok && closeTute())}
      >
        <Field label={open.length ? "Other copies" : "How many came"}>{() => <Step value={n} label="Copies that came" min={1} onChange={setN} />}</Field>
        <Field label="Printing cost, if you know it">{(id) => <input id={id} className="ps-field" inputMode="decimal" value={cost} placeholder="Rs" onChange={(e) => setCost(e.target.value.replace(/[^\d.]/g, ""))} />}</Field>
      </Form>
    </>
  );
}

function JobCame({ id }: { id: string }) {
  const { act, busy, closeTute, jobs } = useTuteDesk();
  const j = jobs.find((x) => x.id === id);
  const rest = j ? Math.max(j.qty - j.receivedQty, 1) : 1;
  const [n, setN] = useState(rest);
  const [cost, setCost] = useState(j?.cost?.toString() ?? "");
  if (!j) return <p className="tt-say">This order is finished.</p>;
  return (
    <Form busy={busy || !n} send={`Add ${n}`} onSend={() => act(() => receivePrintJobAction({ id, qty: n, cost: cost === "" ? null : Number(cost) })).then((ok) => ok && closeTute())}>
      <Field label={j.receivedQty ? `${j.receivedQty} of ${j.qty} came before` : `${j.qty} ordered`}>{() => <Step value={n} label="Copies that came" min={1} onChange={setN} />}</Field>
      {n < rest && <p className="tt-say">The other {rest - n} stay on order.</p>}
      <Field label="Printing cost, if you know it">{(f) => <input id={f} className="ps-field" inputMode="decimal" value={cost} placeholder="Rs" onChange={(e) => setCost(e.target.value.replace(/[^\d.]/g, ""))} />}</Field>
    </Form>
  );
}

function JobEdit({ id }: { id: string }) {
  const { act, busy, closeTute, jobs } = useTuteDesk();
  const j = jobs.find((x) => x.id === id);
  const [n, setN] = useState(j?.qty ?? 1);
  const [due, setDue] = useState(j?.dueDate ?? "");
  const [printer, setPrinter] = useState(j?.printerId ?? "");
  if (!j) return <p className="tt-say">This order is finished.</p>;
  const least = Math.max(j.receivedQty, 1);
  return (
    <>
      <Form
        busy={busy || n < least}
        send="Save"
        onSend={(f) =>
          act(() => updatePrintJobAction({ id, qty: n, printer_id: printer || null, due_date: due || null, cost: num(f, "cost"), note: text(f, "note") })).then((ok) => ok && closeTute())
        }
      >
        <Field label={j.receivedQty ? `Copies, ${j.receivedQty} came already` : "Copies"}>{() => <Step value={n} label="Copies" min={least} onChange={setN} />}</Field>
        <PrinterField value={printer} onChange={setPrinter} />
        <Field label="Ready by">{(f) => <input id={f} type="date" className="ps-field" value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
        <Field label="Printing cost">{(f) => <input id={f} name="cost" className="ps-field" type="number" min={0} step="any" inputMode="decimal" placeholder="Rs" defaultValue={j.cost ?? ""} />}</Field>
        <Field label="Note">{(f) => <input id={f} name="note" className="ps-field" maxLength={300} defaultValue={j.note} />}</Field>
      </Form>
      <div className="tt-rows">
        {j.status === "planned" && (
          <button type="button" disabled={busy} onClick={() => void act(() => setPrintJobStatusAction({ id, status: "printing" })).then((ok) => ok && closeTute())}>
            Printing has started
          </button>
        )}
        <button type="button" data-tone="bad" disabled={busy} onClick={() => void act(() => setPrintJobStatusAction({ id, status: "cancelled" })).then((ok) => ok && closeTute())}>
          Cancel this order
          {j.receivedQty > 0 && <small>the {j.receivedQty} that came stay</small>}
        </button>
      </div>
    </>
  );
}

export function PrinterField({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { printers } = useTuteDesk();
  return (
    <Field label="Printer">
      {(id) => (
        <select id={id} className="ps-field" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Not decided yet</option>
          {printers
            .filter((p) => p.isActive || p.id === value)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </select>
      )}
    </Field>
  );
}

/** The usual printer and the day it is usually ready. A day typed by hand stays. */
export function useOrder(tute: string | null) {
  const { jobs, printers, today } = useTuteDesk();
  const active = printers.filter((p) => p.isActive);
  const [printer, setPrinter] = useState(() => {
    const id = tute ? defaultPrinterIdFor(tute, jobs, active) : (active[0]?.id ?? "none");
    return id === "none" ? "" : id;
  });
  const [typed, setDue] = useState<string | null>(null);
  const days = printers.find((p) => p.id === printer)?.usualDays;
  return { printer, setPrinter, due: typed ?? (days ? addDaysISO(today, days) : ""), setDue };
}

function Order({ t }: { t: Tute }) {
  const { act, busy, closeTute, month } = useTuteDesk();
  const { printer, setPrinter, due, setDue } = useOrder(t.tute_id);
  const [n, setN] = useState(t.print_now || 100);
  const batch = Math.max(t.print_batch, 1);
  const both = t.need_after > 0 && t.print_now > 0 ? Math.ceil((t.print_now + t.need_after) / batch) * batch : 0;
  const send = (f: FormData) =>
    act(() => orderTutesAction({ items: [{ tute_id: t.tute_id, qty: n }], printer_id: printer || null, due_date: due || null, note: text(f, "note") }), {
      say: `${n} of ${t.name} ordered`,
      undo: cancelOrders,
    }).then((ok) => ok && closeTute());
  return (
    <Form busy={busy || !n} send={`Order ${n}`} onSend={send}>
      <Field label="Copies">{() => <Step value={n} label="Copies to order" min={1} onChange={setN} />}</Field>
      {t.print_now > 0 && <p className="tt-say">{orderBreakdown(t)}</p>}
      {both > n && (
        <button type="button" className="tt-link" onClick={() => setN(both)}>
          Make it {both} and {monthLabel(shiftMonth(month, 2), "short")} is covered too
        </button>
      )}
      <PrinterField value={printer} onChange={setPrinter} />
      <Field label="Ready by">{(id) => <input id={id} type="date" className="ps-field" value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
      <Field label="Note">{(id) => <input id={id} name="note" className="ps-field" maxLength={300} />}</Field>
    </Form>
  );
}

function Damaged({ t }: { t: Tute }) {
  const { act, busy, closeTute, left, month } = useTuteDesk();
  const now = left(t.tute_id);
  const [n, setN] = useState(1);
  return (
    <Form
      busy={busy || !n}
      send={`Take ${n} off the shelf`}
      onSend={(f) =>
        act(() => damagedTuteAction({ tute_id: t.tute_id, qty: n, month, note: text(f, "note") }), {
          undo: () => countTuteAction({ tute_id: t.tute_id, counted: now, note: "Damaged copies put back" }),
        }).then((ok) => ok && closeTute())
      }
    >
      <Field label="Damaged copies">{() => <Step value={n} label="Damaged copies" min={1} max={now} onChange={setN} />}</Field>
      <Field label="What happened">{(id) => <input id={id} name="note" className="ps-field" maxLength={300} />}</Field>
    </Form>
  );
}

/** Which folders it is in. A class that has started giving it keeps it. */
function Classes({ t }: { t: Tute }) {
  const { attach, busy, classes, detach, hues } = useTuteDesk();
  if (!classes.length) return <p className="tt-say">There are no classes yet.</p>;
  return (
    <div className="tt-rows">
      {classes.map((c) => {
        const link = c.tutes.find((x) => x.id === t.tute_id);
        const started = Boolean(link && (link.given || link.owed));
        return (
          <button key={c.id} type="button" aria-pressed={Boolean(link)} disabled={busy || started} onClick={() => (link ? detach(c.id, t.tute_id) : attach(c.id, t.tute_id))}>
            <i className="tt-hue" style={{ "--h": hues.get(c.id) ?? 255 } as CSSProperties} />
            {c.name}
            {started ? <small>{link!.given} given</small> : link && <CheckIcon className="size-4" />}
          </button>
        );
      })}
    </div>
  );
}

function Details({ t }: { t: Tute }) {
  const { act, busy, canEdit, closeTute, papers, tutes } = useTuteDesk();
  const [cover, setCover] = useState(false);
  const place = `${t.place?.shelf ?? ""} ${t.place?.slot ?? ""}`.trim();
  const save = async (f: FormData) => {
    const ok = await act(() =>
      saveTuteAction({
        id: t.tute_id,
        name: text(f, "name"),
        code: text(f, "code"),
        is_active: f.get("on") !== null,
        pages: num(f, "pages"),
        reorder_level: num(f, "keep"),
        print_batch: num(f, "batch") ?? 1,
        paper_id: text(f, "paper") || null,
      }),
    );
    if (!ok) return;
    const shelf = text(f, "shelf");
    const slot = num(f, "slot");
    if (`${shelf} ${slot ?? ""}`.trim() !== place && !(await act(() => setTutePlaceAction({ tute_id: t.tute_id, rack_shelf: shelf || null, rack_slot: shelf ? slot : null })))) return;
    closeTute();
  };
  if (!canEdit) return null;
  return (
    <>
      <CoverPhoto
        code={t.code}
        name={t.name}
        cover={t.cover}
        busy={cover}
        onFile={(file) => {
          setCover(true);
          void act(() => saveCover(t.tute_id, file)).then(() => setCover(false));
        }}
        onRemove={() => void act(() => setTuteCoverAction({ tute_id: t.tute_id, path: null }))}
      />
      <Form busy={busy} send="Save" onSend={save}>
        <Field label="Name">{(id) => <input id={id} name="name" className="ps-field" required minLength={2} maxLength={150} defaultValue={t.name} />}</Field>
        <div className="tt-pair">
          <Field label="Short code">{(id) => <input id={id} name="code" className="ps-field" maxLength={30} defaultValue={t.code} />}</Field>
          <Field label="Pages">{(id) => <input id={id} name="pages" type="number" min={1} inputMode="numeric" className="ps-field" defaultValue={t.pages ?? ""} />}</Field>
        </div>
        <div className="tt-pair">
          <Field label="Shelf">{(id) => <input id={id} name="shelf" className="ps-field" maxLength={12} placeholder="A" defaultValue={t.place?.shelf ?? ""} />}</Field>
          <Field label="Place on it">{(id) => <input id={id} name="slot" type="number" min={1} max={99} inputMode="numeric" className="ps-field" defaultValue={t.place?.slot ?? ""} />}</Field>
        </div>
        <div className="tt-pair">
          <Field label="Printed in lots of">{(id) => <input id={id} name="batch" type="number" min={1} inputMode="numeric" className="ps-field" defaultValue={t.print_batch} />}</Field>
          <Field label="Always keep">{(id) => <input id={id} name="keep" type="number" min={0} inputMode="numeric" className="ps-field" defaultValue={t.reorder_level ?? ""} />}</Field>
        </div>
        <Field label="PDF in the Paper Library">
          {(id) => (
            <select id={id} name="paper" className="ps-field" defaultValue={t.paper_id ?? ""}>
              <option value="">None</option>
              {papers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          )}
        </Field>
        <label className="tt-check">
          <input type="checkbox" name="on" defaultChecked={t.is_active} />
          On the shelf. Untick it to put this tute away.
        </label>
      </Form>
      {t.status === "not_counted" && !t.classes.length && !t.in_print && tutes.size > 1 && (
        <div className="tt-rows">
          <button type="button" data-tone="bad" disabled={busy} onClick={() => void act(() => deleteTuteAction(t.tute_id)).then((ok) => ok && closeTute())}>
            Delete this tute
            <small>it was never counted</small>
          </button>
        </div>
      )}
    </>
  );
}

/** A name, how many there are, and the class it is for. The rest can wait. */
export function NewTute({ classId }: { classId?: string }) {
  const { act, busy, canPlan, classes, closeTute, month } = useTuteDesk();
  const c = canPlan ? classes.find((x) => x.id === classId) : undefined;
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [n, setN] = useState(100);
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const url = photo?.url;
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const add = async (f: FormData) => {
    let id: string | undefined;
    const into = c && f.get("in") !== null ? { schedule_class_ids: [c.id], schedule_month: month } : {};
    const ok = await act(
      () =>
        saveTuteAction({ name, code, pages: null, reorder_level: null, print_batch: 1, opening_stock: n, ...into }).then((res) => {
          if (res.ok) id = res.data?.id;
          return res;
        }),
      { say: `${name.trim()} is on the shelf` },
    );
    if (!ok) return;
    if (photo && id) {
      const res = await attempt(() => saveCover(id!, photo.file));
      if (!res.ok) await act(async () => ({ ok: false, error: `The tute is saved, but not its cover. ${res.error}` }));
    }
    closeTute();
  };
  return (
    <>
      <h3 className="tt-title">New tute</h3>
      <CoverPhoto code={code} name={name} cover={url} onFile={(file) => setPhoto({ file, url: URL.createObjectURL(file) })} onRemove={() => setPhoto(null)} />
      <Form busy={busy || name.trim().length < 2} send="Put it on the shelf" onSend={add}>
        <Field label="Name">{(id) => <input id={id} className="ps-field" maxLength={150} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <div className="tt-pair">
          <Field label="Short code">{(id) => <input id={id} className="ps-field" maxLength={30} autoComplete="off" placeholder="TH 12" value={code} onChange={(e) => setCode(e.target.value)} />}</Field>
          <Field label="Copies you have">{() => <Step value={n} label="Copies you have" onChange={setN} />}</Field>
        </div>
        {c && (
          <label className="tt-check">
            <input type="checkbox" name="in" defaultChecked />
            Put it in {c.name} too
          </label>
        )}
      </Form>
    </>
  );
}

function Form({ busy, send, onSend, children }: { busy: boolean; send: string; onSend: (f: FormData) => unknown; children: ReactNode }) {
  return (
    <form
      className="tt-form"
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!busy) void onSend(new FormData(e.currentTarget));
      }}
    >
      {children}
      <button type="submit" className="ps-pill" disabled={busy}>
        {send}
      </button>
    </form>
  );
}
