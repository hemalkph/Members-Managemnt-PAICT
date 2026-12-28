"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowLeftIcon, CheckIcon, ChevronDownIcon, CopyIcon, EllipsisIcon, MessageCircleIcon, XIcon } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { formatDay } from "@/lib/core/format";
import { dateInColombo } from "@/lib/core/month";
import { formatPhoneDisplay } from "@/lib/fees/phone";
import { answerMessage, callName, daysWaiting, holderOf, isLater, missing, waited } from "@/lib/issues/rules";
import { KIND, type About, type Entry, type Issue, type IssueDetail, type IssuesSetup } from "@/lib/issues/types";
import { tween } from "@/lib/motion";
import { whatsAppLink } from "@/lib/tasks/whatsapp";
import type { IssuesApi } from "./api";
import { IssueForm, type Draft } from "./issue-form";
import { Face, Mark, Menu, MenuItem, Pick, Press } from "./ui";
import type { Issues } from "./use-issues";

const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function when(at: string | null, today: string): string {
  if (!at) return "";
  const day = dateInColombo(at);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Colombo" }).format(new Date(at));
  return day === today ? time : `${formatDay(day)}, ${time}`;
}

type Answer = { body: string; tutes: string[]; waybill: string };

/** One student: what they said, what we know, what the team did, and the answer. */
export function Conversation({
  id,
  api,
  store,
  setup,
  me,
  today,
  next,
  onOpen,
  onClose,
}: {
  id: string;
  api: IssuesApi;
  store: Issues;
  setup: IssuesSetup;
  me: string;
  today: string;
  next: Issue | null;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const row = store.all[id];
  const [detail, setDetail] = useState<IssueDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  /** Notes on their way, shown at once. */
  const [sending, setSending] = useState<{ request: string; body: string }[]>([]);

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
      if (d) {
        setDetail(d);
        setSending([]);
      }
      setFailed(!d);
    });
    return () => stop.abort();
  }, [api, id, stamp, store.steps]);

  // Something new was said while it is open: bring it into view.
  const lines = useRef<HTMLDivElement>(null);
  const count = (detail?.entries.length ?? 0) + sending.length;
  const seen = useRef(0);
  useEffect(() => {
    if (seen.current && count > seen.current) lines.current?.scrollTo({ top: lines.current.scrollHeight });
    seen.current = count;
  }, [count]);

  const issue = row ?? detail?.issue;
  if (!issue)
    return (
      <div className="si-talk">
        <TalkHead title={failed ? "This issue is not here any more" : "Opening"} onClose={onClose} />
      </div>
    );

  const holder = holderOf(issue, setup.team);
  const mine = holder?.id === me;
  const owner = setup.role === "owner";
  const open = issue.state === "open" && !issue.removed_at;
  const canWork = open && (mine || !holder);
  const canPass = canWork || (open && owner);
  const entries = detail?.entries ?? [];
  const recorder = issue.created_by === me || (issue.created_by === null && owner);
  const canRemove = !issue.removed_at && (owner || (issue.created_by === me && entries.every((e) => e.author === me)));
  const watching = store.here.filter((p) => p.open.includes(id));
  const first = callName(issue.student_name);

  const note = async (body: string) => {
    const request = crypto.randomUUID();
    setSending((s) => [...s, { request, body }]);
    const res = await store.act({}, () => api.note({ id, body, request }));
    if (!res.ok) setSending((s) => s.filter((n) => n.request !== request));
    return res.ok;
  };
  const later = async (days: number, body: string) => {
    const until = plusDays(today, days);
    const was = store.before([id]);
    const res = await store.act({ [id]: { holder: me, later_until: until } }, () => api.later({ id, until, body }));
    if (res.ok) store.said(`${issue.student_name} comes back ${formatDay(until)}`, [id], was);
    return res.ok;
  };
  const solve = async (a: Answer) => {
    const left = missing(issue);
    const all = a.tutes.length === left.length;
    const was = store.before([id]);
    const res = await store.act(
      { [id]: all ? { state: "solved", holder: me, solved_by: me } : { tutes_done: [...issue.tutes_done, ...a.tutes] } },
      () => api.solve({ ids: [id], tutes: left.length ? a.tutes : null, body: a.body, waybill: a.waybill }),
      (rows) => rows?.[0]?.outcome === "solved" || rows?.[0]?.outcome === "part",
    );
    if (!res.ok) return false;
    const outcome = res.data?.[0]?.outcome;
    if (outcome === "solved") {
      setAnswer(a);
      store.said(`${issue.student_name} is solved`, [id], was);
    } else if (outcome === "part") store.said(`${issue.student_name} still waits for ${left.filter((t) => !a.tutes.includes(t)).join(", ")}`, [id], was);
    else toast(outcome === "already" ? "Somebody solved this a moment ago" : "Somebody took this a moment ago");
    return outcome === "solved" || outcome === "part";
  };

  return (
    <div className="si-talk" data-kind={issue.kind}>
      <TalkHead
        title={issue.student_name}
        onClose={onClose}
        menu={
          (recorder && open) || canRemove ? (
            <Menu
              trigger={
                <button type="button" className="si-x" aria-label="More">
                  <EllipsisIcon />
                </button>
              }
            >
              {recorder && open && (
                <MenuItem
                  onSelect={() =>
                    setEditing({
                      name: issue.student_name,
                      phone: issue.phone ? formatPhoneDisplay(issue.phone) : "",
                      student_no: "",
                      year: issue.exam_year,
                      kind: issue.kind,
                      tutes: issue.tutes,
                      details: issue.details,
                    })
                  }
                >
                  Correct the details
                </MenuItem>
              )}
              {canRemove && (
                <MenuItem
                  onSelect={() => {
                    const was = store.before([id]);
                    void store.act({ [id]: { removed_at: new Date().toISOString() } }, () => api.remove(id)).then((res) => {
                      if (!res.ok) return;
                      store.said(`${issue.student_name} is removed`, [id], was);
                      onClose();
                    });
                  }}
                >
                  Remove, it was a mistake
                </MenuItem>
              )}
            </Menu>
          ) : null
        }
      >
        <p className="si-contact">
          {issue.phone ? (
            <>
              <span>{formatPhoneDisplay(issue.phone)}</span>
              <a className="si-link" href={whatsAppLink(issue.phone, "")} target="_blank" rel="noreferrer">
                <MessageCircleIcon /> WhatsApp
              </a>
              <button
                type="button"
                className="si-link"
                onClick={() =>
                  void navigator.clipboard.writeText(formatPhoneDisplay(issue.phone)).then(
                    () => toast("Number copied"),
                    () => toast.error("The number could not be copied"),
                  )
                }
              >
                <CopyIcon /> Copy
              </button>
            </>
          ) : (
            <span>No WhatsApp number</span>
          )}
          {issue.exam_year && <span>{issue.exam_year} A/L</span>}
          {issue.student_no && <span>ID {issue.student_no}</span>}
        </p>
        <div className="si-state">
          {holder ? (
            <span className="si-holder">
              <Face name={holder.name} />
              {!open ? `Solved by ${mine ? "you" : store.nameOf(holder.id)}` : mine ? "You have this" : `${store.nameOf(holder.id)} has this`}
              {isLater(issue, today) && `, back on ${formatDay(issue.later_until)}`}
            </span>
          ) : (
            <span className="si-holder">{open ? "Nobody has this yet" : "Solved"}</span>
          )}
          {watching.length > 0 && <span className="si-watching">{watching.map((p) => p.name.split(" ")[0]).join(", ")} also has this open</span>}
          {open && !holder && (
            <Press tone="ink" onClick={() => void store.take(issue)}>
              Take it
            </Press>
          )}
          {canPass && (
            <Menu
              trigger={
                <Press>
                  Pass to <ChevronDownIcon />
                </Press>
              }
            >
              {setup.team
                .filter((t) => t.id !== issue.holder)
                .map((t) => (
                  <MenuItem key={t.id} onSelect={() => void store.pass(issue, t.id)}>
                    <Face name={t.name} />
                    {t.id === me ? "Me" : t.name}
                  </MenuItem>
                ))}
              {holder && <MenuItem onSelect={() => void store.pass(issue, null)}>Put back for anyone</MenuItem>}
            </Menu>
          )}
        </div>
      </TalkHead>

      {editing ? (
        <form
          className="si-lines"
          data-lenis-prevent
          onSubmit={(e) => {
            e.preventDefault();
            if (!editing.kind) return;
            const { kind, name, phone, year, tutes, details } = editing;
            void store.act({}, () => api.edit({ id, name, phone, year, kind, tutes, details })).then((res) => res.ok && setEditing(null));
          }}
        >
          <IssueForm
            draft={editing}
            set={(part) => setEditing((d) => d && { ...d, ...part })}
            askWho
            issues={store.issues}
            shelf={setup.tutes}
            today={today}
          />
          <div className="si-buttons">
            <Press tone="plain" onClick={() => setEditing(null)}>
              Leave it
            </Press>
            <Press type="submit" tone="ink">
              Save
            </Press>
          </div>
        </form>
      ) : (
        <>
          <div ref={lines} className="si-lines" data-lenis-prevent>
            <Said issue={issue} today={today} />
            {detail && <Known about={detail.about} issue={issue} onOpen={onOpen} />}
            <ol className="si-thread">
              {entries.map((e) => (
                <Line key={e.id} entry={e} me={me} today={today} onEdit={(body) => store.act({}, () => api.editEntry({ entry: e.id, body }))} />
              ))}
              {sending.map((n) => (
                <li key={n.request} className="si-line" data-side="me" data-sending>
                  <p className="si-bubble">{n.body}</p>
                </li>
              ))}
            </ol>
            {detail?.sheet && (
              <details className="si-sheet">
                <summary>The row in the Excel sheet</summary>
                <dl>
                  {Object.entries(detail.sheet).map(([k, v]) => (
                    <Fragment key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </Fragment>
                  ))}
                </dl>
              </details>
            )}
          </div>

          {open ? (
            <Composer
              key={missing(issue).join()}
              issue={issue}
              canWork={canWork}
              holderName={holder && !mine ? store.nameOf(holder.id) : null}
              today={today}
              onNote={note}
              onLater={later}
              onSolve={solve}
            />
          ) : (
            <div className="si-done">
              {answer && issue.state === "solved" && issue.phone && (
                <a
                  className="si-press"
                  data-tone="ink"
                  href={whatsAppLink(issue.phone, answerMessage(issue, answer.body, answer.tutes, answer.waybill))}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircleIcon /> Tell {first} on WhatsApp
                </a>
              )}
              {answer && next && (
                <Press onClick={() => onOpen(next.id)}>
                  Next, {next.student_name}
                </Press>
              )}
              {!issue.removed_at &&
                !answer &&
                (reason === null ? (
                  <Press onClick={() => setReason("")}>{first} came back</Press>
                ) : (
                  <form
                    className="si-back"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!reason.trim()) return;
                      void store
                        .act({ [id]: { state: "open", holder: null, tutes_done: [], later_until: null, waiting_since: today } }, () =>
                          api.reopen({ id, body: reason }),
                        )
                        .then((res) => res.ok && setReason(null));
                    }}
                  >
                    <input
                      className="si-input"
                      autoFocus
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="What is still wrong?"
                      aria-label="What is still wrong?"
                      maxLength={1000}
                    />
                    <Press type="submit" tone="ink" disabled={!reason.trim()}>
                      Open it again
                    </Press>
                  </form>
                ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function TalkHead({ title, menu, onClose, children }: { title: string; menu?: React.ReactNode; onClose: () => void; children?: React.ReactNode }) {
  return (
    <header className="si-talk-head">
      <button type="button" className="si-x si-goback" onClick={onClose} aria-label="Back to the list">
        <ArrowLeftIcon />
      </button>
      <h2>{title}</h2>
      {menu}
      <button type="button" className="si-x si-shut" onClick={onClose} aria-label="Close">
        <XIcon />
      </button>
      {children}
    </header>
  );
}

/** What the student said, in their colour. */
function Said({ issue, today }: { issue: Issue; today: string }) {
  return (
    <motion.div className="si-said" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={tween("sheet")}>
      <p className="si-said-kind">
        <Mark kind={issue.kind} />
        {KIND[issue.kind].label}
        <span>{issue.state === "open" ? `waiting ${daysWaiting(issue, today) ? waited(daysWaiting(issue, today)) : "since today"}` : formatDay(issue.reported_on)}</span>
      </p>
      {issue.tutes.length > 0 && (
        <ul>
          {issue.tutes.map((t) => (
            <li key={t} data-done={issue.tutes_done.includes(t) || undefined}>
              {issue.tutes_done.includes(t) && <CheckIcon aria-label="Sent" />}
              {t}
            </li>
          ))}
        </ul>
      )}
      {issue.details && <p>{issue.details}</p>}
    </motion.div>
  );
}

const month = (iso: string) => new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const PARCEL: Record<string, string> = { delivered: "delivered", returned: "came back", lost: "lost" };

/** What the system already knows, so nobody has to look in four pages. */
function Known({ about, issue, onOpen }: { about: About; issue: Issue; onOpen: (id: string) => void }) {
  const has = (tute: string) => missing(issue).some((t) => tute.toLowerCase().startsWith(t.toLowerCase()));
  if (!about.paid.length && !about.parcels.length && !about.given.length && !about.others.length)
    return <p className="si-known-none">{issue.phone ? "This number is not in our lists." : "Add a WhatsApp number to see what we know."}</p>;
  return (
    <dl className="si-known">
      {about.paid.length > 0 && (
        <>
          <dt>Paid</dt>
          <dd>
            {about.paid.map((p) => (
              <span key={p.class}>
                {p.class}, {[...p.months].sort().map(month).join(", ")}
              </span>
            ))}
          </dd>
        </>
      )}
      {about.parcels.length > 0 && (
        <>
          <dt>Posted</dt>
          <dd>
            {about.parcels.map((p, i) => (
              <span key={i}>
                {month(p.month)} parcel, {PARCEL[p.status] ?? (p.handed_over_at ? formatDay(dateInColombo(p.handed_over_at)) : "not posted yet")}
                {p.tracking && `, ${p.tracking}`}
                {p.tutes.length > 0 && (
                  <>
                    {", with "}
                    {p.tutes.map((t, n) => (
                      <Fragment key={t}>
                        {n > 0 && ", "}
                        {has(t) ? <mark>{t}</mark> : t}
                      </Fragment>
                    ))}
                  </>
                )}
              </span>
            ))}
          </dd>
        </>
      )}
      {about.given.length > 0 && (
        <>
          <dt>In class</dt>
          <dd>
            {about.given.map((g) => (
              <span key={`${g.tute}${g.on}${g.owed}`}>
                {has(g.tute) ? <mark>{g.tute}</mark> : g.tute}, {g.owed ? "still owed" : g.on ? `given ${formatDay(g.on)}` : "given"}
              </span>
            ))}
          </dd>
        </>
      )}
      {about.others.length > 0 && (
        <>
          <dt>Also wrote</dt>
          <dd>
            {about.others.map((o) => (
              <button key={o.id} type="button" className="si-link" onClick={() => onOpen(o.id)}>
                {o.tutes.join(", ") || o.details || KIND[o.kind].label}, {o.state === "open" ? "still open" : `solved, ${formatDay(o.reported_on)}`}
              </button>
            ))}
          </dd>
        </>
      )}
    </dl>
  );
}

/** One thing somebody did. Only the person who wrote it can change the words. */
function Line({ entry: e, me, today, onEdit }: { entry: Entry; me: string; today: string; onEdit: (body: string) => Promise<{ ok: boolean }> }) {
  const [text, setText] = useState<string | null>(null);
  const who = e.author === me ? "You" : e.author_name.split(" ")[0];
  const toMe = e.to_user === me ? "you" : (e.to_name?.split(" ")[0] ?? "someone");
  const time = when(e.at, today);
  const did: Record<Entry["kind"], string> = {
    recorded: e.from_sheet ? "Written in the Excel sheet" : `${who} wrote this down${e.to_user && e.to_user !== e.author ? ` for ${toMe}` : ""}`,
    took: `${who} took it`,
    passed: `${who} passed it to ${toMe}`,
    put_back: `${who} put it back for anyone`,
    note: who,
    later: `${who} put it off to ${formatDay(e.until)}`,
    sent: `${who} sent ${e.tutes.join(", ")}`,
    solved: e.from_sheet && !e.author ? `Solved, the sheet says ${e.author_name}` : `${who} solved it`,
    reopened: `${who} opened it again`,
    changed: `${who} corrected the details`,
    removed: `${who} removed it`,
  };
  const said = e.kind === "note" || Boolean(e.body) || Boolean(e.waybill);
  const own = e.author === me && !e.from_sheet && ["note", "later", "sent", "solved", "reopened"].includes(e.kind) && Boolean(e.body);
  const line = (
    <p className="si-did">
      {did[e.kind]}
      {time && <time dateTime={e.at ?? undefined}>{time}</time>}
      {e.edited_at && <span>changed</span>}
      {own && text === null && (
        <button type="button" className="si-link" onClick={() => setText(e.body)}>
          Change
        </button>
      )}
    </p>
  );
  if (!said) return <li className="si-line">{line}</li>;
  return (
    <li className="si-line" data-side={e.author === me ? "me" : "team"} data-answer={e.kind === "solved" || e.kind === "sent" || undefined}>
      {text === null ? (
        <p className="si-bubble">
          {e.body}
          {e.waybill && <span className="si-waybill">Tracking {e.waybill}</span>}
        </p>
      ) : (
        <form
          className="si-back"
          onSubmit={(ev) => {
            ev.preventDefault();
            void onEdit(text).then((res) => res.ok && setText(null));
          }}
        >
          <input className="si-input" autoFocus value={text} onChange={(ev) => setText(ev.target.value)} aria-label="Your words" maxLength={1000} />
          <Press type="submit" tone="ink">
            {text.trim() || e.kind !== "note" ? "Save" : "Remove"}
          </Press>
        </form>
      )}
      {line}
    </li>
  );
}

function Composer({
  issue,
  canWork,
  holderName,
  today,
  onNote,
  onLater,
  onSolve,
}: {
  issue: Issue;
  canWork: boolean;
  holderName: string | null;
  today: string;
  onNote: (body: string) => Promise<boolean>;
  onLater: (days: number, body: string) => Promise<boolean>;
  onSolve: (a: Answer) => Promise<boolean>;
}) {
  const left = missing(issue);
  const [body, setBody] = useState("");
  const [sent, setSent] = useState(left);
  const [waybill, setWaybill] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const post = issue.kind === "tute" || issue.kind === "post";

  const go = async (fn: () => Promise<boolean>) => {
    setBusy(true);
    const words = body;
    if (await fn()) setBody((b) => (b === words ? "" : b));
    setBusy(false);
  };
  const solve = () => void go(() => onSolve({ body: body.trim(), tutes: sent, waybill: waybill?.trim() ?? "" }));
  const note = () => body.trim() && void go(() => onNote(body.trim()));

  return (
    <form
      className="si-composer"
      onSubmit={(e) => {
        e.preventDefault();
        note();
      }}
    >
      {!canWork && holderName && <p className="si-hint">{holderName} has this one. You can still leave a note.</p>}
      {canWork && (
        <>
          {left.length > 1 && (
            <fieldset className="si-picks">
              <legend>Which ones did you send?</legend>
              {left.map((t) => (
                <Pick key={t} on={sent.includes(t)} onClick={() => setSent((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]))}>
                  {t}
                </Pick>
              ))}
            </fieldset>
          )}
          <div className="si-picks">
            {KIND[issue.kind].answers.map((a) => (
              <Pick key={a} on={body === a} onClick={() => setBody(body === a ? "" : a)}>
                {a}
              </Pick>
            ))}
            {post && waybill === null && (
              <button type="button" className="si-link" onClick={() => setWaybill("")}>
                Tracking number
              </button>
            )}
          </div>
          {waybill !== null && (
            <input
              className="si-input"
              autoFocus
              value={waybill}
              onChange={(e) => setWaybill(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
              placeholder="Speed Post tracking number"
              aria-label="Speed Post tracking number"
              maxLength={40}
            />
          )}
        </>
      )}
      <textarea
        className="si-input"
        rows={1}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={canWork ? "What did you do? Or a note for the team" : "A note for the team"}
        aria-label={canWork ? "What did you do? Or a note for the team" : "A note for the team"}
        maxLength={1000}
      />
      <div className="si-buttons">
        {canWork && (
          <Menu
            align="start"
            trigger={
              <Press tone="plain" disabled={busy}>
                Later <ChevronDownIcon />
              </Press>
            }
          >
            {(
              [
                [1, "Tomorrow"],
                [3, "In 3 days"],
                [7, "Next week"],
              ] as const
            ).map(([days, label]) => (
              <MenuItem key={days} note={formatDay(plusDays(today, days))} onSelect={() => void go(() => onLater(days, body.trim()))}>
                {label}
              </MenuItem>
            ))}
          </Menu>
        )}
        <Press type="submit" disabled={!body.trim() || busy}>
          Add note
        </Press>
        {canWork && (
          <Press tone="ink" disabled={busy || (left.length > 0 && !sent.length)} onClick={solve}>
            {sent.length < left.length && sent.length ? `Sent ${sent.length} of ${left.length}` : "Solved"}
          </Press>
        )}
      </div>
    </form>
  );
}
