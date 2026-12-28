"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CornerDownLeftIcon, SearchIcon, XIcon } from "lucide-react";
import { formatPhoneDisplay, normalizeWaPhone } from "@/lib/fees/phone";
import { daysWaiting, holderOf, waited, whatIsWrong } from "@/lib/issues/rules";
import { KIND, type Found, type FoundStudent, type Issue, type IssuesSetup } from "@/lib/issues/types";
import type { IssuesApi } from "./api";
import { IssueForm, type Draft } from "./issue-form";
import { Mark, Pick, Press } from "./ui";
import type { Issues } from "./use-issues";

type Option = { type: "issue"; issue: Issue } | { type: "student"; student: FoundStudent } | { type: "new" };
type Last = Pick<Draft, "kind" | "tutes" | "details" | "year">;
const SEARCH_MS = 200;
const empty: Draft = { name: "", phone: "", student_no: "", year: null, kind: null, tutes: [], details: "" };

/** Who wrote to us, what is wrong, done. It looks for the student first, so nobody is written down twice. */
export function AddBar({
  api,
  store,
  setup,
  me,
  today,
  onOpen,
}: {
  api: IssuesApi;
  store: Issues;
  setup: IssuesSetup;
  me: string;
  today: string;
  onOpen: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; data: Found | null }>({ q: "", data: null });
  const [active, setActive] = useState(0);
  const [draft, setDraft] = useState<(Draft & { known: boolean }) | null>(null);
  const [forWhom, setForWhom] = useState<string | null>(null);
  const [last, setLast] = useState<Last | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const text = q.trim();

  useEffect(() => {
    if (text.length < 2) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      const data = await api.find(text, stop.signal);
      if (stop.signal.aborted) return;
      setFound({ q: text, data });
      setActive(0);
    }, SEARCH_MS);
    return () => {
      stop.abort();
      clearTimeout(timer);
    };
  }, [api, text]);

  const ready = text.length >= 2 && found.q === text;
  const options: Option[] =
    text.length < 2
      ? []
      : [
          ...(found.data?.issues ?? []).map((issue) => ({ type: "issue" as const, issue })),
          ...(found.data?.students ?? []).map((student) => ({ type: "student" as const, student })),
          { type: "new" as const },
        ];
  const isNumber = /^[\d\s+()-]+$/.test(text);

  const choose = (o: Option) => {
    if (o.type === "issue") {
      onOpen(o.issue.id);
      setQ("");
      return;
    }
    const s = o.type === "student" ? o.student : null;
    setDraft({
      ...empty,
      name: s?.name ?? (isNumber ? "" : text),
      phone: s?.phone ?? (isNumber ? text : ""),
      student_no: s?.student_no ?? "",
      year: s?.year ?? last?.year ?? null,
      known: Boolean(s?.phone),
    });
    setForWhom(null);
  };

  const close = () => {
    setDraft(null);
    setQ("");
    requestAnimationFrame(() => input.current?.focus());
  };

  const problem = !draft
    ? null
    : !draft.name.trim()
      ? "Add the name"
      : draft.phone.trim() && !normalizeWaPhone(draft.phone)
        ? "Check the number"
        : !draft.kind
          ? "Choose what is wrong"
          : draft.kind === "tute" && !draft.tutes.length && !draft.details.trim()
            ? "Choose the tute"
            : draft.kind !== "tute" && !draft.details.trim()
              ? "Say what happened"
              : null;

  const save = () => {
    if (!draft?.kind || problem) return;
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const issue: Issue = {
      id,
      no: Number.MAX_SAFE_INTEGER,
      exam_year: draft.year,
      student_name: draft.name.trim(),
      phone: normalizeWaPhone(draft.phone),
      student_no: draft.student_no || null,
      kind: draft.kind,
      details: draft.details.trim(),
      tutes: draft.tutes,
      tutes_done: [],
      reported_on: today,
      waiting_since: today,
      state: "open",
      holder: forWhom,
      held_at: null,
      later_until: null,
      solved_by: null,
      solved_at: null,
      created_by: me,
      created_at: now,
      updated_at: "",
      removed_at: null,
      sheet_ref: null,
    };
    setLast({ kind: draft.kind, tutes: draft.tutes, details: draft.details, year: draft.year });
    const kept = draft;
    close();
    void store
      .add(issue, () =>
        api.add({
          id,
          name: issue.student_name,
          phone: kept.phone,
          student_no: kept.student_no,
          year: kept.year,
          kind: issue.kind,
          details: issue.details,
          tutes: issue.tutes,
          for: forWhom,
        }),
      )
      .then((ok) => {
        if (ok) store.said(`${issue.student_name} is added`, [id], { [id]: { removed_at: now } });
        // Not saved: everything typed comes back.
        else setDraft((d) => d ?? kept);
      });
  };

  if (draft)
    return (
      <form
        className="si-add"
        data-open
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
        }}
      >
        <div className="si-add-head">
          <h2>{draft.known ? draft.name : "A new student"}</h2>
          {draft.known && (
            <p>
              {formatPhoneDisplay(normalizeWaPhone(draft.phone))}
              {draft.year ? `, ${draft.year} A/L` : ""}
            </p>
          )}
          <button type="button" className="si-x" onClick={close} aria-label="Close without adding">
            <XIcon />
          </button>
        </div>
        {last?.kind && !draft.kind && (
          <button
            type="button"
            className="si-again"
            data-kind={last.kind}
            onClick={() => setDraft({ ...draft, kind: last.kind, tutes: last.tutes, details: last.details })}
          >
            <Mark kind={last.kind} />
            Same as the last one: {last.tutes.join(", ") || last.details || KIND[last.kind].label}
          </button>
        )}
        <IssueForm
          draft={draft}
          set={(part) => setDraft((d) => d && { ...d, ...part })}
          askWho={!draft.known}
          issues={store.issues}
          shelf={setup.tutes}
          today={today}
          focus={draft.known ? "kind" : draft.name ? "phone" : "name"}
        />
        <div className="si-add-foot">
          <fieldset className="si-picks">
            <legend>Who does it?</legend>
            <Pick on={forWhom === null} onClick={() => setForWhom(null)}>
              Anyone
            </Pick>
            {[...setup.team].sort((a, b) => Number(b.id === me) - Number(a.id === me)).map((t) => (
              <Pick key={t.id} on={forWhom === t.id} onClick={() => setForWhom(t.id)}>
                {t.id === me ? "Me" : t.name.split(" ")[0]}
              </Pick>
            ))}
          </fieldset>
          <Press type="submit" tone="ink" disabled={Boolean(problem)}>
            {problem ?? "Add"}
          </Press>
        </div>
      </form>
    );

  return (
    <div className="si-add" data-open={options.length > 0 || undefined}>
      <div className="si-ask">
        <SearchIcon aria-hidden />
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Who wrote to us? Name or number"
          aria-label="Who wrote to us? Name or WhatsApp number"
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-activedescendant={options.length ? `${listId}-${active}` : undefined}
          autoComplete="off"
          maxLength={80}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQ("");
            if (!options.length) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
            }
            if (e.key === "Enter" && ready) {
              e.preventDefault();
              choose(options[Math.min(active, options.length - 1)]);
            }
          }}
        />
        {q && (
          <button type="button" className="si-x" onClick={() => setQ("")} aria-label="Clear">
            <XIcon />
          </button>
        )}
      </div>
      <ul id={listId} role="listbox" aria-label="Students and issues" className="si-found" data-lenis-prevent hidden={!options.length} aria-busy={!ready}>
        {options.map((o, i) => (
          <li
            key={o.type === "issue" ? o.issue.id : o.type === "student" ? `${o.student.name}${o.student.phone}${o.student.year}` : "new"}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            className="si-option"
            onMouseMove={() => setActive(i)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(o)}
          >
            {o.type === "issue" ? (
              <>
                <Mark kind={o.issue.kind} />
                <span className="si-option-main">
                  <b>{o.issue.student_name}</b>
                  <span>{whatIsWrong(o.issue) || KIND[o.issue.kind].label}</span>
                </span>
                <span className="si-option-side">
                  {o.issue.state === "solved"
                    ? "Solved before"
                    : `${holderOf(o.issue, setup.team) ? `With ${store.nameOf(o.issue.holder) === "You" ? "you" : store.nameOf(o.issue.holder)}` : "Waiting"}, ${waited(daysWaiting(o.issue, today))}`}
                </span>
              </>
            ) : o.type === "student" ? (
              <>
                <span className="si-option-main">
                  <b>{o.student.name}</b>
                  <span>
                    {[o.student.phone && formatPhoneDisplay(o.student.phone), o.student.year && `${o.student.year} A/L`].filter(Boolean).join(", ")}
                  </span>
                </span>
                <span className="si-option-side">{o.student.places.join(", ")}</span>
              </>
            ) : (
              <span className="si-option-main">
                <b>Add {isNumber ? "this number" : `“${text}”`} as someone new</b>
              </span>
            )}
            {i === active && <CornerDownLeftIcon aria-hidden className="si-enter" />}
          </li>
        ))}
      </ul>
    </div>
  );
}
