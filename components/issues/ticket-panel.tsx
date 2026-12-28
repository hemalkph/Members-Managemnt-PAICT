"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { CopyIcon, MessageCircleIcon, XIcon } from "lucide-react";
import { Dialog } from "radix-ui";
import { Checkbox } from "@/components/ui/checkbox";
import { formatDay } from "@/lib/core/format";
import { dateInColombo } from "@/lib/core/month";
import { daysWaiting, didWhat, doneMessage, holderOf, idIsOf, isLate, issueText, showPhone, ticketMessage, waited } from "@/lib/issues/rules";
import type { About, Entry, FoundStudent, Issue, IssueDetail, IssuesSetup, SameSender } from "@/lib/issues/types";
import { whatsAppLink } from "@/lib/tasks/whatsapp";
import { cn } from "@/lib/utils";
import type { IssuesApi } from "./api";
import { wordsOf } from "./new-issue";
import { Btn, copy, Face, FIELD, FOCUS, FromStudent, HolderPick, KindPick, KindTag, Stars, StatusPick, StatusTag, Tell, TextCell } from "./ui";
import type { Issues } from "./use-issues";

export function when(at: string | null, today: string): string {
  if (!at) return "";
  const day = dateInColombo(at);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Colombo" }).format(new Date(at));
  return day === today ? time : `${formatDay(day)}, ${time}`;
}

type Props = {
  api: IssuesApi;
  store: Issues;
  setup: IssuesSetup;
  me: string;
  today: string;
  years: number[];
  onOpen: (id: string) => void;
  onClose: () => void;
  onAnother: (student: FoundStudent) => void;
};

/** One ticket beside the sheet, over it on a phone. The sheet stays usable, so another row can be pressed. */
export function TicketPanel({ id, ...props }: Props & { id: string | null }) {
  return (
    <Dialog.Root open={id !== null} modal={false} onOpenChange={(o) => !o && props.onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onInteractOutside={(e) => e.preventDefault()}
          // Escape in a field leaves the field, not the ticket.
          onEscapeKeyDown={(e) => (e.target as HTMLElement).matches("input, select") && e.preventDefault()}
          className="bg-popover data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right-8 data-[state=closed]:fade-out-0 data-[state=open]:slide-in-from-right-8 data-[state=open]:fade-in-0 fixed inset-y-0 right-0 z-50 flex w-full flex-col text-sm shadow-xl outline-none duration-200 sm:w-[25rem] sm:border-l"
        >
          {id && <Ticket key={id} id={id} {...props} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Ticket({ id, api, store, setup, me, today, years, onOpen, onClose, onAnother }: Props & { id: string }) {
  const row = store.all[id];
  const [detail, setDetail] = useState<IssueDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);

  const { look } = store;
  useEffect(() => {
    look(id);
    return () => look(null);
  }, [look, id]);

  // Reads again after each of my steps and after anybody else's.
  const stamp = row?.updated_at;
  useEffect(() => {
    const stop = new AbortController();
    void api.load(id, stop.signal).then((d) => {
      if (stop.signal.aborted) return;
      if (d) setDetail(d);
      setFailed(!d);
    });
    return () => stop.abort();
  }, [api, id, stamp, store.steps]);

  const issue = row ?? detail?.issue;
  const close = (
    <Dialog.Close className={cn("hover:bg-accent -mr-1.5 grid size-10 shrink-0 place-items-center rounded-md md:size-8", FOCUS)} aria-label="Close">
      <XIcon className="size-4" />
    </Dialog.Close>
  );
  if (!issue)
    return (
      <header className="flex items-center justify-between border-b px-4 py-2">
        <Dialog.Title className="text-sm font-medium">{failed ? "This ticket could not be opened" : "Opening the ticket"}</Dialog.Title>
        {close}
      </header>
    );

  const owner = setup.role === "owner";
  const entries = detail?.entries ?? [];
  const about = detail?.about;
  const { url, names, stars } = setup.help;
  const real = idIsOf(issue, names);
  const guess = issue.student_no ? undefined : setup.guesses[id];
  const mayWrite = store.mayWrite(issue) && !issue.removed_at;
  const mayRemove = !issue.removed_at && detail && (owner || (issue.created_by === me && entries.every((e) => e.author === me)));
  const watching = store.here.filter((p) => p.open.includes(id)).map((p) => p.name.split(" ")[0]);
  const resolved = issue.status === "resolved";
  const others = about?.others ?? [];

  return (
    <>
      <header className="flex items-start gap-2 border-b px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-xs tabular-nums">
            {issue.ticket}
            <button type="button" aria-label="Copy the ticket number" onClick={() => copy(issue.ticket, "Ticket number")} className={cn("hover:bg-accent text-muted-foreground grid size-8 place-items-center rounded-md md:size-6", FOCUS)}>
              <CopyIcon className="size-3.5" />
            </button>
            {issue.from_student && <FromStudent />}
          </p>
          <Dialog.Title className="text-base leading-snug font-medium">{issue.student_name}</Dialog.Title>
          {watching.length > 0 && <p className="text-muted-foreground text-xs">{watching.join(", ")} also {watching.length > 1 ? "have" : "has"} this open</p>}
        </div>
        {close}
      </header>

      <div data-lenis-prevent className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto overscroll-contain px-4 py-3">
        {issue.removed_at && <p className="text-muted-foreground">This ticket was removed</p>}
        <div className="grid grid-cols-2 gap-2 [&>*]:h-9 md:[&>*]:h-8">
          <StatusPick status={issue.status} label="Status" onPick={(s) => void store.set(issue, "status", s)} />
          <HolderPick holder={holderOf(issue, setup.team)} team={setup.team} me={me} label="Assigned to" onPick={(to) => void store.set(issue, "holder", to)} className="rounded-md border px-2" />
        </div>

        {editing ? (
          <Correct issue={issue} years={years} store={store} onDone={() => setEditing(false)} />
        ) : (
          <section>
            <div className="flex items-start justify-between gap-2">
              <p className="py-1 text-sm break-words">{wordsOf(issue)}</p>
              {mayWrite && (
                <Btn tone="plain" onClick={() => setEditing(true)} className="px-2 font-normal">
                  Correct
                </Btn>
              )}
            </div>
            <p className={cn("text-muted-foreground text-xs", isLate(issue, today) && "text-destructive")}>
              Reported {formatDay(issue.reported_on)}
              {!resolved && daysWaiting(issue, today) > 0 && `, waiting ${waited(daysWaiting(issue, today))}`}
            </p>
          </section>
        )}

        {issue.photo &&
          detail &&
          (detail.photo ? (
            <a href={detail.photo} target="_blank" rel="noreferrer" title="Open the photo" className={cn("w-fit rounded-lg", FOCUS)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a private link that ends after ten minutes */}
              <img src={detail.photo} alt="Photo from the student" className="max-h-56 rounded-lg border object-contain" />
            </a>
          ) : (
            <p className="text-muted-foreground">The student added a photo, but it did not reach us</p>
          ))}

        <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-y-0.5 [&>dt]:text-muted-foreground">
          <dt>Category</dt>
          <dd className="max-w-40 py-0.5">
            <KindPick kind={issue.kind} label="Category" onPick={(k) => void store.set(issue, "kind", k)} />
          </dd>
          <dt>Student ID</dt>
          <dd className="flex items-center gap-1 tabular-nums">
            <TextCell value={issue.student_no ?? ""} label="Student ID" empty="No ID yet" inputMode="numeric" maxLength={10} className="min-h-9 md:min-h-7" onSave={(v) => store.set(issue, "student_no", v || null)} />
            {guess && (
              <Btn onClick={() => void store.set(issue, "student_no", guess)} className="px-2 font-normal">
                Is it {guess}?
              </Btn>
            )}
          </dd>
          {real && (
            <dd className="text-destructive col-start-2 px-1 pb-1">
              {issue.student_no} is {real} in our records. Ask the student before you use it
            </dd>
          )}
          <dt>WhatsApp</dt>
          <dd className="flex items-center tabular-nums">
            {issue.phone ? (
              <>
                <span className="flex-1 px-1">{showPhone(issue.phone)}</span>
                <button type="button" aria-label="Copy the number" onClick={() => copy(showPhone(issue.phone), "Number")} className={cn("hover:bg-accent grid size-9 place-items-center rounded-md md:size-7", FOCUS)}>
                  <CopyIcon className="size-3.5" />
                </button>
                <a aria-label="Open the chat in WhatsApp" href={whatsAppLink(issue.phone, "")} target="_blank" rel="noreferrer" className={cn("hover:bg-accent grid size-9 place-items-center rounded-md md:size-7", FOCUS)}>
                  <MessageCircleIcon className="size-3.5" />
                </a>
              </>
            ) : (
              <TextCell value="" label="WhatsApp number" empty="No number" inputMode="tel" className="min-h-9 md:min-h-7" onSave={(v) => store.setPhone(issue, v)} />
            )}
          </dd>
          <dt>Exam year</dt>
          <dd className="flex min-h-9 items-center px-1 tabular-nums md:min-h-7">{issue.exam_year ?? "Not known"}</dd>
          <dt>Waybill</dt>
          <dd className="tabular-nums">
            <TextCell value={issue.waybill ?? ""} label="Waybill" empty="Add" className="min-h-9 md:min-h-7" onSave={(v) => store.set(issue, "waybill", v || null)} />
          </dd>
          {stars?.[id] && (
            <>
              <dt>Stars</dt>
              <dd className="flex min-h-9 items-center px-1 md:min-h-7">
                <Stars n={stars[id]} />
              </dd>
            </>
          )}
        </dl>

        <section className="bg-muted/60 rounded-lg p-2">
          <p className="px-1 pb-1">{resolved ? "Tell the student it is done" : "Give the student this ticket number"}</p>
          <Tell phone={issue.phone} message={resolved ? doneMessage(issue, url) : ticketMessage(issue)} className="bg-card border" />
        </section>

        <Part title={others.length ? `All issues of this student (${others.length + 1})` : "No other issues of this student"}>
          {others.length > 0 && (
            <ul className="divide-y rounded-lg border">
              {others.map((o) => (
                <li key={o.id}>
                  <button type="button" onClick={() => onOpen(o.id)} className={cn("hover:bg-accent grid w-full grid-cols-[minmax(0,1fr)] gap-1 rounded-lg px-2 py-2 text-left", FOCUS)}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-xs tabular-nums">{o.ticket}</span>
                      <StatusTag status={o.status} />
                    </span>
                    <span className="flex items-center gap-2">
                      <KindTag kind={o.kind} />
                      <span className="truncate">{issueText(o)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Btn
            className="mt-2 font-normal"
            onClick={() => onAnother({ name: issue.student_name, phone: issue.phone, student_no: issue.student_no, year: issue.exam_year, places: [] })}
          >
            Another issue for this student
          </Btn>
        </Part>

        {about && <Known about={about} />}

        <Part title="What happened">
          <ol className="grid gap-2.5">
            {entries.map((e) => (
              <Line key={e.id} entry={e} me={me} today={today} onEdit={(body) => store.act({}, () => api.editEntry({ entry: e.id, body })).then((r) => r.ok)} />
            ))}
          </ol>
        </Part>

        {detail?.sheet && (
          <details>
            <summary className={cn("text-muted-foreground cursor-pointer rounded", FOCUS)}>The row in the Excel sheet</summary>
            <dl className="mt-2 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-y-1">
              {Object.entries(detail.sheet).map(([k, v]) => (
                <Fragment key={k}>
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="break-words">{v}</dd>
                </Fragment>
              ))}
            </dl>
          </details>
        )}

        {detail?.sender && <SameSenderPart key={detail.sender.reports.map((r) => r.id).join()} id={id} sender={detail.sender} api={api} store={store} onClose={onClose} />}

        {mayRemove && (
          <Btn
            tone="plain"
            className="text-destructive w-fit px-2 font-normal"
            onClick={() => {
              const was = store.before(id);
              void store.act({ [id]: { removed_at: new Date().toISOString() } }, () => api.remove(id)).then((res) => {
                if (!res.ok) return;
                store.said(`${issue.ticket} is removed`, id, was);
                onClose();
              });
            }}
          >
            Remove this ticket
          </Btn>
        )}
      </div>

      {!issue.removed_at && <NoteBox onSave={(body) => store.note(id, body)} />}
    </>
  );
}

/** For a flood of made-up reports. A school or a mobile network can share one connection, so the names are there to look at. */
function SameSenderPart({ id, sender, api, store, onClose }: { id: string; sender: SameSender; api: IssuesApi; store: Issues; onClose: () => void }) {
  const { blocked, reports } = sender;
  const [keep, setKeep] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const ids = reports.map((r) => r.id).filter((r) => !keep.includes(r));
  return (
    <details>
      <summary className={cn("text-muted-foreground cursor-pointer rounded", FOCUS)}>Is this spam?</summary>
      <div className="mt-2 grid gap-2">
        {reports.length > 0 && (
          <>
            <p>New reports from the same connection, within a day of this one. Real students can share a connection, so untick any that look real</p>
            <ul className="max-h-60 divide-y overflow-y-auto rounded-md border" data-lenis-prevent>
              {reports.map((r) => (
                <li key={r.id}>
                  <label className="hover:bg-accent/60 flex cursor-pointer items-start gap-2.5 px-2.5 py-2">
                    <Checkbox className="mt-0.5" checked={!keep.includes(r.id)} onCheckedChange={(on) => setKeep((k) => (on ? k.filter((x) => x !== r.id) : [...k, r.id]))} />
                    <span className="min-w-0">
                      <span className="block truncate">
                        {r.name} <span className="text-muted-foreground tabular-nums">{r.ticket}</span>
                      </span>
                      <span className="text-muted-foreground block truncate">{r.details}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {reports.length > 0 && (
            <Btn
              className="text-destructive font-normal"
              disabled={busy || !ids.length}
              onClick={() => {
                const was = store.before(...ids);
                setBusy(true);
                void store.act({}, () => api.removeReports({ ids })).then((res) => {
                  setBusy(false);
                  if (!res.ok || !res.data?.length) return;
                  const n = res.data.length;
                  store.said(`${n} ${n === 1 ? "report is" : "reports are"} removed`, res.data, was);
                  if (res.data.includes(id)) onClose();
                });
              }}
            >
              Remove {ids.length} {ids.length === 1 ? "report" : "reports"}
            </Btn>
          )}
          <Btn
            className="font-normal"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void store.act({}, () => api.blockSender({ id, on: !blocked })).then(() => setBusy(false));
            }}
          >
            {blocked ? "Unblock" : "Block for a day"}
          </Btn>
        </div>
        {blocked && <p className="text-muted-foreground">Blocked. New reports from this connection are asked to write on WhatsApp instead</p>}
      </div>
    </details>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h3 className="mb-1.5 text-sm font-medium">{title}</h3>
    {children}
  </section>
);

function NoteBox({ onSave }: { onSave: (body: string) => Promise<boolean> }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex gap-2 border-t px-4 py-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!body.trim() || busy) return;
        setBusy(true);
        void onSave(body.trim()).then((ok) => {
          setBusy(false);
          if (ok) setBody("");
        });
      }}
    >
      <input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a note for the team" aria-label="A note for the team" maxLength={1000} className={cn(FIELD, "md:h-8")} />
      <Btn type="submit" tone="main" disabled={!body.trim() || busy} className="h-10 md:h-8">
        Add note
      </Btn>
    </form>
  );
}

/** Correcting what was written down. Only for the person who wrote it. */
function Correct({ issue, years, store, onDone }: { issue: Issue; years: number[]; store: Issues; onDone: () => void }) {
  const [d, setD] = useState({ student_name: issue.student_name, phone: issue.phone ? showPhone(issue.phone) : "", exam_year: issue.exam_year, details: issueText(issue) });
  const [busy, setBusy] = useState(false);
  const field = (label: string, key: "student_name" | "phone" | "details", max: number) => (
    <label className="grid gap-1">
      <span className="text-muted-foreground text-xs">{label}</span>
      <input autoFocus={key === "details"} value={d[key]} onChange={(e) => setD({ ...d, [key]: e.target.value })} maxLength={max} className={FIELD} />
    </label>
  );
  return (
    <form
      className="grid gap-2 rounded-lg border p-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        void store.write(issue, d).then((ok) => {
          setBusy(false);
          if (ok) onDone();
        });
      }}
    >
      {field("Issue", "details", 1000)}
      {field("Student", "student_name", 160)}
      <div className="grid grid-cols-2 gap-2">
        {field("WhatsApp", "phone", 30)}
        <label className="grid gap-1">
          <span className="text-muted-foreground text-xs">Exam year</span>
          <select value={d.exam_year ?? ""} onChange={(e) => setD({ ...d, exam_year: Number(e.target.value) || null })} className={FIELD}>
            {!d.exam_year && <option value="">Not known</option>}
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <Btn tone="plain" onClick={onDone}>
          Leave it
        </Btn>
        <Btn type="submit" tone="main" disabled={busy || !d.student_name.trim() || !d.details.trim()}>
          Save
        </Btn>
      </div>
    </form>
  );
}

const month = (iso: string) => new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const PARCEL: Record<string, string> = { delivered: "delivered", returned: "came back", lost: "lost" };

/** What the system already knows, so nobody has to look in four pages. */
function Known({ about }: { about: About }) {
  if (!about.paid.length && !about.parcels.length && !about.given.length) return null;
  return (
    <Part title="What we know">
      <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-y-1.5 [&>dt]:text-muted-foreground">
        {about.paid.length > 0 && (
          <>
            <dt>Paid</dt>
            <dd>
              {about.paid.map((p) => (
                <p key={p.class}>
                  {p.class}, {[...p.months].sort().map(month).join(", ")}
                </p>
              ))}
            </dd>
          </>
        )}
        {about.parcels.length > 0 && (
          <>
            <dt>Posted</dt>
            <dd>
              {about.parcels.map((p, i) => (
                <p key={i}>
                  {month(p.month)} parcel, {PARCEL[p.status] ?? (p.handed_over_at ? formatDay(dateInColombo(p.handed_over_at)) : "not posted yet")}
                  {p.tracking && `, ${p.tracking}`}
                  {p.tutes.length > 0 && `, with ${p.tutes.join(", ")}`}
                </p>
              ))}
            </dd>
          </>
        )}
        {about.given.length > 0 && (
          <>
            <dt>In class</dt>
            <dd>
              {about.given.map((g) => (
                <p key={`${g.tute}${g.on}${g.owed}`}>
                  {g.tute}, {g.owed ? "still owed" : g.on ? `given ${formatDay(g.on)}` : "given"}
                </p>
              ))}
            </dd>
          </>
        )}
      </dl>
    </Part>
  );
}

/** One thing somebody did. Only the person who wrote it can change the words. */
function Line({ entry: e, me, today, onEdit }: { entry: Entry; me: string; today: string; onEdit: (body: string) => Promise<boolean> }) {
  const [text, setText] = useState<string | null>(null);
  const name = e.author === me ? "You" : (e.author_name.split(" ")[0] ?? "Someone");
  const did = e.from_sheet
    ? e.kind === "recorded"
      ? "Written in the Excel sheet"
      : `${didWhat({ kind: e.kind })} in the Excel sheet`
    : didWhat({ kind: e.kind, by: e.author_name, to: e.to_name, field: e.field, old: e.old_value, new: e.new_value, until: e.until, tutes: e.tutes });
  const own = e.author === me && !e.from_sheet && e.kind === "note";
  return (
    <li className="flex gap-2">
      <Face name={e.author_name} className="mt-px" />
      <div className="min-w-0 flex-1">
        <p>
          {!(e.from_sheet && e.kind === "recorded") && `${name} `}
          {did}
          <span className="text-muted-foreground ml-1.5 text-xs tabular-nums">
            {when(e.at, today)}
            {e.edited_at && ", changed"}
          </span>
        </p>
        {text === null ? (
          e.body && (
            <p className="bg-muted/60 mt-1 rounded-md px-2 py-1.5 break-words">
              {e.body}
              {own && (
                <button type="button" onClick={() => setText(e.body)} className={cn("text-muted-foreground -my-2 ml-1 rounded px-1 py-2 text-xs underline underline-offset-2", FOCUS)}>
                  Change
                </button>
              )}
            </p>
          )
        ) : (
          <form
            className="mt-1 flex gap-2"
            onSubmit={(ev) => {
              ev.preventDefault();
              void onEdit(text.trim()).then((ok) => ok && setText(null));
            }}
          >
            <input autoFocus value={text} onChange={(ev) => setText(ev.target.value)} aria-label="Your note" maxLength={1000} className={FIELD} />
            <Btn type="submit" className="h-10 md:h-7">
              {text.trim() ? "Save" : "Remove"}
            </Btn>
          </form>
        )}
        {e.waybill && <p className="text-muted-foreground tabular-nums">Waybill {e.waybill}</p>}
      </div>
    </li>
  );
}
