"use client";

import { useState } from "react";
import { MessageCircleIcon, PencilIcon, PhoneIcon } from "lucide-react";
import { toast } from "sonner";
import { MenuItem, PaperMenu } from "@/components/paper/menu";
import { Booklet, PenTick } from "@/components/paper/kit";
import { useTuteDesk, type Tute } from "@/components/tutes/desk/context";
import { Field, Step } from "@/components/tutes/desk/parts";
import { cancelOrders, isOpen, PrinterField, useOrder } from "@/components/tutes/desk/tute";
import { orderTutesAction, savePrinterAction, setPrintJobStatusAction } from "@/lib/actions/tutes";
import { plural } from "@/lib/class-desk/todos";
import { formatDate, formatLKR } from "@/lib/core/format";
import { monthLabel, shiftMonth } from "@/lib/core/month";
import { feeWhatsAppUrl } from "@/lib/fees/templates";
import { normalizeWaPhone } from "@/lib/fees/phone";
import { formatPressOrderText, METHOD_LABEL, orderBreakdown } from "@/lib/tutes/helpers";
import type { TuteForecastCheck, TutePrinter, TutePrintJob } from "@/lib/tutes/queries";

/** One paper for the printer, what is still at the printer, and the printers. */
export function PrintOrder({ report, pace }: { report: TuteForecastCheck[]; pace: { samples: number; needed: number } }) {
  const { jobs, printers, canEdit } = useTuteDesk();
  const open = jobs.filter(isOpen);
  const past = jobs.filter((j) => !isOpen(j));
  const paid = past.reduce((n, j) => n + (j.cost ?? 0), 0);
  const [adding, setAdding] = useState(false);
  return (
    <div className="tt-print">
      <OrderPaper />
      <div className="tt-side">
        <section>
          <h3>At the printer</h3>
          {open.length ? (
            <ul className="tt-jobs">
              {open.map((j) => (
                <Job key={j.id} j={j} />
              ))}
            </ul>
          ) : (
            <p className="ps-q">Nothing is being printed.</p>
          )}
          {past.length > 0 && (
            <details>
              <summary>
                {plural(past.length, "finished order")}
                {paid > 0 && `, ${formatLKR(paid)}`}
              </summary>
              <ul className="tt-jobs">
                {past.map((j) => (
                  <li key={j.id}>
                    <span>
                      {j.tuteName}
                      <small>
                        {j.status === "cancelled" ? `Cancelled${j.receivedQty ? `, ${j.receivedQty} came` : ""}` : `${j.receivedQty} came ${formatDate(j.receivedAt)}`}
                        {j.cost !== null && `, ${formatLKR(j.cost)}`}
                        {j.note && `, ${j.note}`}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
        <section>
          <h3>Printers</h3>
          <ul className="tt-jobs">
            {printers.map((p) => (
              <Printer key={p.id} p={p} />
            ))}
          </ul>
          {canEdit &&
            (adding ? (
              <PrinterForm onDone={() => setAdding(false)} />
            ) : (
              <button type="button" className="ps-link" onClick={() => setAdding(true)}>
                Add a printer
              </button>
            ))}
        </section>
        <Guesses report={report} pace={pace} />
      </div>
    </div>
  );
}

function OrderPaper() {
  const { act, busy, canEdit, month, printers, today, tutes } = useTuteDesk();
  const rows = [...tutes.values()].filter((t) => t.is_active && t.print_now > 0).sort((a, b) => (a.print_by ?? "").localeCompare(b.print_by ?? "") || a.name.localeCompare(b.name));
  const [off, setOff] = useState<string[]>([]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const { printer, setPrinter, due, setDue } = useOrder(rows[0]?.tute_id ?? null);
  const many = (t: Tute) => qty[t.tute_id] ?? t.print_now;
  const ticked = rows.filter((t) => !off.includes(t.tute_id) && many(t) > 0);
  const words = formatPressOrderText(ticked.map((t) => ({ ...t, print_now: many(t) })), month, today);
  const wa = normalizeWaPhone(printers.find((p) => p.id === printer)?.phone ?? "");

  const order = () =>
    void act(() => orderTutesAction({ items: ticked.map((t) => ({ tute_id: t.tute_id, qty: many(t) })), printer_id: printer || null, due_date: due || null }), { undo: cancelOrders });

  return (
    <div className="ps-paper tt-order">
      <div className="ps-holes" />
      <div className="ps-in">
        <div className="ps-head">
          <h2>Print order</h2>
          <span className="ps-red">{monthLabel(month, "short")}</span>
        </div>
        {!rows.length ? (
          <div className="tt-calm">
            <p>Nothing to print now.</p>
            <p>
              The shelf and the open orders cover {monthLabel(month)} and {monthLabel(shiftMonth(month, 1))}.
            </p>
          </div>
        ) : (
          <>
            <ul className="tt-lines">
              {rows.map((t) => {
                const on = !off.includes(t.tute_id);
                const now = !t.print_by || t.print_by <= today;
                return (
                  <li key={t.tute_id} data-off={on ? undefined : ""}>
                    <button
                      type="button"
                      className="ps-check"
                      role="checkbox"
                      aria-checked={on}
                      aria-label={`Order ${t.name}`}
                      disabled={!canEdit}
                      onClick={() => setOff(on ? [...off, t.tute_id] : off.filter((x) => x !== t.tute_id))}
                    >
                      <PenTick on={on} />
                    </button>
                    <Booklet code={t.code} name={t.name} cover={t.cover} width={29} plain />
                    <span>
                      <b>{t.name}</b>
                      <small data-tone={now ? "bad" : undefined}>{now ? "Send it today" : `Send it by ${formatDate(t.print_by)}`}</small>
                      <small>{orderBreakdown(t)}</small>
                    </span>
                    {canEdit ? <Step value={many(t)} label={`Copies of ${t.name}`} disabled={!on} onChange={(n) => setQty({ ...qty, [t.tute_id]: n })} /> : <b className="ps-n">{t.print_now}</b>}
                  </li>
                );
              })}
            </ul>
            {canEdit && (
              <div className="tt-pair tt-form">
                <PrinterField value={printer} onChange={setPrinter} />
                <Field label="Ready by">{(id) => <input id={id} type="date" className="ps-field" value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
              </div>
            )}
            <div className="tt-order-do">
              {canEdit && (
                <button type="button" className="ps-pill" disabled={busy || !ticked.length} onClick={order}>
                  Order {plural(ticked.length, "tute")}
                </button>
              )}
              {wa && ticked.length > 0 && (
                <a className="ps-link" href={feeWhatsAppUrl(wa, words)} target="_blank" rel="noreferrer">
                  Send it on WhatsApp
                </a>
              )}
              <button
                type="button"
                className="ps-link"
                disabled={!ticked.length}
                onClick={() =>
                  navigator.clipboard.writeText(words).then(
                    () => toast.success("Copied. Paste it to the printer."),
                    () => toast.error("The browser did not allow copying."),
                  )
                }
              >
                Copy the words
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Job({ j }: { j: TutePrintJob }) {
  const { act, canEdit, openTute, printers, today, tutes } = useTuteDesk();
  const t = tutes.get(j.tuteId);
  const late = j.dueDate !== null && j.dueDate < today;
  const at = `job-${j.id}`;
  return (
    <li data-at={at} tabIndex={-1}>
      <Booklet code={t?.code ?? ""} name={j.tuteName} cover={t?.cover} width={29} plain />
      <span>
        {j.tuteName}
        <small>
          {j.receivedQty ? `${j.receivedQty} of ${j.qty} came` : `${j.qty} ordered`}, {printers.find((p) => p.id === j.printerId)?.name ?? "no printer yet"}
          {j.status === "printing" && ", printing"}
          {j.note && `, ${j.note}`}
        </small>
        {j.dueDate && <small data-tone={late ? "bad" : undefined}>{late ? `Late, it was due ${formatDate(j.dueDate)}` : `Ready by ${formatDate(j.dueDate)}`}</small>}
        {j.receivedQty > 0 && (
          <span className="tt-bar-in" aria-hidden>
            <i style={{ width: `${Math.min(100, (j.receivedQty / j.qty) * 100)}%` }} />
          </span>
        )}
      </span>
      {canEdit && (
        <>
          <button type="button" className="ps-ghost" onClick={() => openTute(at, j.tuteId, { page: `job:${j.id}` })}>
            They came
          </button>
          <PaperMenu label="More">
            {j.status === "planned" && <MenuItem onSelect={() => void act(() => setPrintJobStatusAction({ id: j.id, status: "printing" }))}>Printing has started</MenuItem>}
            <MenuItem onSelect={() => setTimeout(() => openTute(at, j.tuteId, { page: `edit:${j.id}` }))}>Change or cancel</MenuItem>
          </PaperMenu>
        </>
      )}
    </li>
  );
}

function Printer({ p }: { p: TutePrinter }) {
  const { canEdit, jobs } = useTuteDesk();
  const [edit, setEdit] = useState(false);
  const done = jobs.filter((j) => j.printerId === p.id && j.receivedAt);
  const days = done.length ? Math.round(done.reduce((n, j) => n + Date.parse(j.receivedAt!) - Date.parse(j.createdAt), 0) / done.length / 86_400_000) : null;
  const wa = normalizeWaPhone(p.phone);
  if (edit)
    return (
      <li>
        <PrinterForm p={p} onDone={() => setEdit(false)} />
      </li>
    );
  return (
    <li>
      <span>
        {p.name}
        <small>
          {p.isActive ? "" : "Not used now, "}usually {plural(p.usualDays, "day")}
          {days !== null && `, really ${plural(days, "day")}`}
          {p.phone && `, ${p.phone}`}
        </small>
        {p.notes && <small>{p.notes}</small>}
      </span>
      {p.phone && (
        <a className="ps-step" href={`tel:${p.phone.replace(/[^+\d]/g, "")}`} aria-label={`Call ${p.name}`}>
          <PhoneIcon className="size-4" />
        </a>
      )}
      {wa && (
        <a className="ps-step" href={feeWhatsAppUrl(wa, `Hello ${p.name}, how is our tute order going?`)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${p.name}`}>
          <MessageCircleIcon className="size-4" />
        </a>
      )}
      {canEdit && (
        <button type="button" className="ps-step" aria-label={`Change ${p.name}`} onClick={() => setEdit(true)}>
          <PencilIcon className="size-4" />
        </button>
      )}
    </li>
  );
}

function PrinterForm({ p, onDone }: { p?: TutePrinter; onDone: () => void }) {
  const { act, busy } = useTuteDesk();
  const [days, setDays] = useState(p?.usualDays ?? 7);
  return (
    <form
      className="tt-form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const s = (k: string) => String(f.get(k) ?? "").trim();
        void act(() => savePrinterAction({ id: p?.id, name: s("name"), phone: s("phone"), notes: s("notes"), usual_days: days, is_active: !p || f.get("on") !== null })).then((ok) => ok && onDone());
      }}
    >
      <Field label="Name">{(id) => <input id={id} name="name" className="ps-field" required minLength={2} maxLength={100} defaultValue={p?.name} />}</Field>
      <Field label="Phone">{(id) => <input id={id} name="phone" type="tel" inputMode="tel" className="ps-field" defaultValue={p?.phone} />}</Field>
      <Field label="Days they usually take">{() => <Step value={days} label="Days they usually take" min={1} max={90} onChange={setDays} />}</Field>
      <Field label="Note">{(id) => <input id={id} name="notes" className="ps-field" maxLength={300} defaultValue={p?.notes} />}</Field>
      {p && (
        <label className="tt-check">
          <input type="checkbox" name="on" defaultChecked={p.isActive} />
          We still use this printer
        </label>
      )}
      <div className="tt-order-do">
        <button type="submit" className="ps-pill" disabled={busy || !days}>
          Save
        </button>
        <button type="button" className="ps-link" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

const close = (c: TuteForecastCheck) => Math.max(0, 100 - (Math.abs(c.forecast - c.actual) / Math.max(c.actual, 1)) * 100);

/** How near the page's guesses were, so nobody has to trust them blindly. */
function Guesses({ report, pace }: { report: TuteForecastCheck[]; pace: { samples: number; needed: number } }) {
  if (!report.length) return null;
  const names = [...new Set(report.map((r) => r.className))];
  const all = Math.round(report.reduce((n, c) => n + close(c), 0) / report.length);
  return (
    <section>
      <details>
        <summary>The guesses were {all}% right</summary>
        <ul className="tt-jobs">
          {names.map((name) => {
            const own = report.filter((r) => r.className === name);
            return (
              <li key={name}>
                <span>
                  {name}
                  <small>
                    {own.map((c) => `${monthLabel(c.month, "short")} guessed ${c.forecast}, came ${c.actual}`).join(". ")}. Worked out from: {METHOD_LABEL[own.at(-1)!.method]}.
                  </small>
                </span>
                <b className="ps-n">{Math.round(own.reduce((n, c) => n + close(c), 0) / own.length)}%</b>
              </li>
            );
          })}
        </ul>
        {pace.samples < pace.needed && (
          <p className="ps-q">
            Guessing in the middle of a month starts after {pace.needed} months of lists. There are {pace.samples} now.
          </p>
        )}
      </details>
    </section>
  );
}
