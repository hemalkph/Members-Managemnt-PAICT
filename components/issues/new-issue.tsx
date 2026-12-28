"use client";

import { useEffect, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import { Popover } from "radix-ui";
import { normalizeWaPhone } from "@/lib/fees/phone";
import { holderOf, issueText, sameStudent, showPhone, usualWords } from "@/lib/issues/rules";
import { KIND, type Found, type FoundStudent, type Issue, type IssueKind, type IssuesSetup } from "@/lib/issues/types";
import { cn } from "@/lib/utils";
import type { IssuesApi } from "./api";
import { Btn, FIELD, HolderPick, KindPick, PickMenu, StatusTag } from "./ui";
import type { Issues } from "./use-issues";

type Draft = {
  id: string | null;
  year: number | null;
  name: string;
  phone: string;
  student_no: string;
  kind: IssueKind | null;
  details: string;
  holder: string | null;
};
const EMPTY: Draft = { id: null, year: null, name: "", phone: "", student_no: "", kind: null, details: "", holder: null };
const isNumber = (s: string) => /^[\d\s+()-]+$/.test(s);
const focus = (field: string) => document.querySelector<HTMLElement>(`[data-new="${field}"]`)?.focus();

export type Seed = { key: number; student: FoundStudent };
type Props = {
  api: IssuesApi;
  store: Issues;
  setup: IssuesSetup;
  me: string;
  today: string;
  /** The year tab. A student with another exam year wins over it. */
  year: number | null;
  years: number[];
  /** A student to start with, from "Another issue" in an open ticket. */
  seed: Seed | null;
  onOpen: (id: string) => void;
  onSaved: (year: number) => void;
};

/** One new issue being written. The row in the sheet and the form on a phone are two looks of it. */
function useNewIssue({ api, store, setup, me, today, year: tab, seed, onSaved }: Props) {
  const fromSeed = (s: FoundStudent): Draft => ({ ...EMPTY, ...studentPart(s) });
  const [draft, setDraft] = useState<Draft>(() => (seed ? fromSeed(seed.student) : EMPTY));
  const [seeded, setSeeded] = useState(seed?.key);
  const [lastYear, setLastYear] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [kindOpen, setKindOpen] = useState(false);
  /** The text the list belongs to; null while nobody is typing a name. */
  const [asking, setAsking] = useState<string | null>(null);
  const [found, setFound] = useState<{ q: string; data: Found } | null>(null);
  const [active, setActive] = useState(-1);
  if (seed && seed.key !== seeded) {
    setSeeded(seed.key);
    setDraft(fromSeed(seed.student));
    setProblem(null);
  }
  useEffect(() => {
    if (seeded !== undefined) focus("kind");
  }, [seeded]);

  const q = asking?.trim() ?? "";
  useEffect(() => {
    if (q.length < 2) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      void api.find(q, stop.signal).then((data) => data && !stop.signal.aborted && setFound({ q, data }));
    }, 180);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [api, q]);

  const year = draft.year ?? tab ?? lastYear;
  const set = (part: Partial<Draft>) => {
    setProblem(null);
    setDraft((d) => ({ ...d, ...part }));
  };

  // The last answer stays on screen while the next one loads, so the list does not jump.
  const data = q.length >= 2 ? found?.data : undefined;
  const students = data?.students ?? [];
  const tickets = (data?.issues ?? []).filter((i) => i.ticket.toLowerCase().includes(q.toLowerCase())).slice(0, 3);

  const openFor = (s: { name: string; phone: string | null; student_no: string | null; year: number | null }) => {
    const who = { student_name: s.name, phone: s.phone, student_no: s.student_no, exam_year: s.year };
    return s.name.trim() ? store.issues.filter((i) => i.status !== "resolved" && sameStudent(i, who)) : [];
  };
  const already = openFor({ name: draft.name, phone: normalizeWaPhone(draft.phone), student_no: draft.student_no || null, year });

  function choose(s: FoundStudent) {
    set(studentPart(s));
    setAsking(null);
    setActive(-1);
    // Known student: what is left is the category and the words.
    setKindOpen(true);
  }

  function save() {
    const name = draft.name.trim();
    const phone = normalizeWaPhone(draft.phone);
    const [missing, why] =
      !name || isNumber(name)
        ? ["name", "Write the student's name first"]
        : draft.student_no && !/^\d{4,10}$/.test(draft.student_no.trim())
          ? ["student_no", "A student ID has only digits"]
          : draft.phone.trim() && !phone
            ? ["phone", "Check the WhatsApp number, for example 0771234567"]
            : !draft.kind
              ? ["kind", null]
              : !draft.details.trim()
                ? ["details", "Write what is wrong"]
                : !year
                  ? ["year", "Choose the exam year"]
                  : [null, null];
    if (missing || !draft.kind || !year) {
      if (missing === "name") leaveName();
      // Enter after a new name only means "go on", so the list opening is enough.
      if (missing === "kind") return setKindOpen(true);
      setProblem(why);
      if (missing) focus(missing);
      return;
    }
    const id = draft.id ?? crypto.randomUUID();
    const kept = { ...draft, id };
    const now = new Date().toISOString();
    const issue: Issue = {
      id,
      no: Number.MAX_SAFE_INTEGER,
      ticket: "Saving",
      status: "pending",
      exam_year: year,
      student_name: name,
      phone,
      student_no: draft.student_no.trim() || null,
      kind: draft.kind,
      details: draft.details.trim(),
      tutes: [],
      tutes_done: [],
      waybill: null,
      last_note: null,
      last_note_by: null,
      last_step: null,
      reported_on: today,
      waiting_since: today,
      state: "open",
      holder: draft.holder,
      held_at: null,
      later_until: null,
      solved_by: null,
      solved_at: null,
      created_by: me,
      created_at: now,
      updated_at: "",
      removed_at: null,
      sheet_ref: null,
      link: "",
      from_student: false,
      photo: false,
    };
    // Ready for the next one at once.
    setDraft(EMPTY);
    setAsking(null);
    setProblem(null);
    setLastYear(year);
    onSaved(year);
    focus("name");
    void store
      .add(issue, () =>
        api.add({
          id,
          year,
          name,
          phone: draft.phone,
          student_no: draft.student_no,
          kind: issue.kind,
          details: issue.details,
          for: draft.holder,
        }),
      )
      // Not saved: everything typed comes back, unless the next one is already being written.
      .then((ok) => !ok && setDraft((d) => (d === EMPTY ? kept : d)));
  }

  const typed = (name: string) => {
    set({ name });
    setAsking(name);
    setActive(-1);
  };
  /** A number typed where the name goes is a number. */
  function leaveName() {
    setAsking(null);
    const digits = draft.name.replace(/\D/g, "");
    if (!draft.name.trim() || !isNumber(draft.name)) return;
    if (digits.length >= 9) set({ name: "", phone: draft.name });
    else if (digits.length >= 4) set({ name: "", student_no: digits });
  }

  const options: ({ student: FoundStudent } | { ticket: Issue })[] = [...tickets.map((ticket) => ({ ticket })), ...students.map((student) => ({ student }))];
  return {
    draft, set, year, problem, kindOpen, setKindOpen, already, openFor, save, choose, typed, leaveName, options, active, setActive,
    listOpen: q.length >= 2 && options.length > 0,
    closeList: () => setAsking(null),
    holder: holderOf({ holder: draft.holder }, setup.team),
    words: draft.kind ? usualWords(store.issues, draft.kind, setup.tutes).slice(0, 30) : [],
  };
}
type New = ReturnType<typeof useNewIssue>;

const studentPart = (s: FoundStudent): Partial<Draft> => ({
  name: s.name,
  phone: s.phone ? showPhone(s.phone) : "",
  student_no: s.student_no ?? "",
  year: s.year,
});

const optionId = (i: number) => `new-issue-option-${i}`;

/** The student field: a name, a number, a student ID or a ticket. */
function StudentField({ n, onOpen, inline, className }: { n: New; onOpen: (id: string) => void; inline?: boolean; className?: string }) {
  const pick = (i: number) => {
    const o = n.options[i];
    if (!o) return;
    if ("student" in o) return n.choose(o.student);
    n.typed("");
    onOpen(o.ticket.id);
  };
  const input = (
    <input
      data-new="name"
      role="combobox"
      aria-label="Student"
      aria-expanded={n.listOpen}
      aria-controls="new-issue-students"
      aria-autocomplete="list"
      aria-activedescendant={n.listOpen && n.active >= 0 ? optionId(n.active) : undefined}
      autoComplete="off"
      maxLength={160}
      placeholder="Name or number"
      value={n.draft.name}
      onChange={(e) => n.typed(e.target.value)}
      onBlur={n.leaveName}
      onKeyDown={(e) => {
        if (n.listOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
          e.preventDefault();
          const step = e.key === "ArrowDown" ? 1 : -1;
          n.setActive((n.active + step + n.options.length + (n.active < 0 && step < 0 ? 1 : 0)) % n.options.length);
        } else if (n.listOpen && e.key === "Enter" && n.active >= 0) {
          e.preventDefault();
          e.stopPropagation();
          pick(n.active);
        } else if (n.listOpen && e.key === "Escape") {
          e.stopPropagation();
          n.closeList();
        }
      }}
      className={cn(FIELD, className)}
    />
  );
  const list = n.listOpen && (
    <ul id="new-issue-students" role="listbox" aria-label="Students we know" className="grid gap-0.5">
      {n.options.map((o, i) => (
        <li
          key={i}
          id={optionId(i)}
          role="option"
          aria-selected={i === n.active}
          // Keeps the typing where it is until the choice is made.
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => pick(i)}
          onPointerMove={() => i !== n.active && n.setActive(i)}
          className={cn("cursor-default rounded-md px-2 py-1.5 text-sm", i === n.active && "bg-accent")}
        >
          {"ticket" in o ? (
            <>
              <span className="flex items-center gap-2">
                <span className="tabular-nums">Open {o.ticket.ticket}</span>
                <StatusTag status={o.ticket.status} />
              </span>
              <span className="text-muted-foreground block truncate text-xs">{o.ticket.student_name}</span>
            </>
          ) : (
            <>
              <span className="flex items-baseline justify-between gap-3">
                <span className="truncate font-medium">{o.student.name}</span>
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">{o.student.student_no ?? "No ID yet"}</span>
              </span>
              <span className="text-muted-foreground flex justify-between gap-3 text-xs tabular-nums">
                <span className="truncate">{[o.student.phone && showPhone(o.student.phone), o.student.year].filter(Boolean).join(", ") || o.student.places.join(", ")}</span>
                {n.openFor(o.student).length > 0 && <span className="text-foreground shrink-0">{n.openFor(o.student).length} open</span>}
              </span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
  if (inline)
    return (
      <>
        {input}
        {list && <div className="bg-background mt-1 max-h-56 overflow-y-auto rounded-md border p-1">{list}</div>}
      </>
    );
  return (
    <Popover.Root open={n.listOpen}>
      <Popover.Anchor asChild>{input}</Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          collisionPadding={12}
          data-lenis-prevent
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          className="bg-popover data-[state=open]:animate-in data-[state=open]:fade-in-0 z-[60] max-h-80 w-80 overflow-y-auto rounded-lg border p-1 shadow-md duration-150"
        >
          {list}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Enter anywhere in the new issue saves it, or goes to what is still missing. */
const enterSaves = (n: New) => (e: KeyboardEvent) => {
  if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
  e.preventDefault();
  n.save();
};

function YearPick({ n, years, className, children }: { n: New; years: number[]; className?: string; children: ReactNode }) {
  return (
    <PickMenu
      field="year"
      label={`Exam year: ${n.year ?? "not chosen"}`}
      value={n.year ? String(n.year) : null}
      options={years.map((y) => ({ value: String(y), label: String(y) }))}
      onPick={(y) => n.set({ year: Number(y) })}
      className={className}
    >
      {children}
    </PickMenu>
  );
}

const Already = ({ n, onOpen }: { n: New; onOpen: (id: string) => void }) =>
  n.already.length > 0 && (
    <span>
      Already open for this student:{" "}
      {n.already.slice(0, 3).map((i, k) => (
        <span key={i.id}>
          {k > 0 && ", "}
          <button type="button" onClick={() => onOpen(i.id)} className="focus-visible:ring-ring/60 rounded underline underline-offset-2 outline-none focus-visible:ring-2">
            {i.ticket}
          </button>{" "}
          {KIND[i.kind].label}
        </span>
      ))}
    </span>
  );

const text = (n: New, key: "student_no" | "phone" | "details", more: ComponentProps<"input">) => ({
  "data-new": key,
  autoComplete: "off",
  value: n.draft[key],
  onChange: (e: { target: { value: string } }) => n.set({ [key]: e.target.value }),
  ...more,
});

/** The first row of the sheet, always empty and ready. It stays in sight while the sheet scrolls. */
export function NewIssueRow(props: Props) {
  const n = useNewIssue(props);
  const { onOpen } = props;
  const cell = "bg-[color-mix(in_oklch,var(--primary)_10%,var(--card))] sticky top-[calc(2rem-1px)] z-20 h-10 border-r border-b px-1.5";
  return (
    <tbody onKeyDown={enterSaves(n)} aria-label="New issue">
      <tr>
        <td className={cn(cell, "left-0 z-30")}>
          <YearPick n={n} years={props.years} className="hover:bg-foreground/5 flex h-7 w-full items-center gap-1 px-1 text-left tabular-nums">
            <span className="font-medium">New</span> {n.year ?? "year"}
          </YearPick>
        </td>
        <td className={cn(cell, "left-[124px] z-30")}>
          <StudentField n={n} onOpen={onOpen} />
        </td>
        <td className={cell}>
          <input {...text(n, "student_no", { placeholder: "If any", "aria-label": "Student ID", inputMode: "numeric", maxLength: 10 })} className={cn(FIELD, "tabular-nums")} />
        </td>
        <td className={cell}>
          <input {...text(n, "phone", { placeholder: "Number", "aria-label": "WhatsApp number", inputMode: "tel", maxLength: 30 })} className={cn(FIELD, "tabular-nums")} />
        </td>
        <td className={cell}>
          <KindPick field="kind" kind={n.draft.kind} label="Category" open={n.kindOpen} onOpenChange={n.setKindOpen} onPick={(kind) => n.set({ kind })} focusAfter={() => focus("details")} className="h-7 md:h-7" />
        </td>
        <td className={cell}>
          <span className="flex gap-1.5">
            <input {...text(n, "details", { placeholder: "What is wrong, then Enter", "aria-label": "Issue", list: "new-issue-words", maxLength: 1000 })} className={FIELD} />
            <Btn tone="main" onClick={n.save} className="h-7 px-2.5 md:h-7">
              Add
            </Btn>
            <datalist id="new-issue-words">
              {n.words.map((w) => (
                <option key={w} value={w} />
              ))}
            </datalist>
          </span>
        </td>
        <td className={cn(cell, "text-muted-foreground")}>
          <span className="px-1">Pending</span>
        </td>
        <td className={cell}>
          <HolderPick holder={n.holder} team={props.setup.team} me={props.me} label="Assigned to" onPick={(holder) => n.set({ holder })} />
        </td>
        {props.setup.help.stars && <td className={cell} />}
        <td className={cn(cell, "text-muted-foreground")}>
          <span className="px-1">Today</span>
        </td>
        <td className={cell} colSpan={3} />
      </tr>
      {(n.problem || n.already.length > 0) && (
        <tr>
          <td colSpan={props.setup.help.stars ? 13 : 12} className="bg-[color-mix(in_oklch,var(--primary)_10%,var(--card))] sticky top-[calc(4.5rem-2px)] z-20 border-b px-0 py-1.5 text-xs">
            <span role="status" className="sticky left-0 inline-block px-3">
              {n.problem ? <span className="text-destructive">{n.problem}</span> : <Already n={n} onOpen={onOpen} />}
            </span>
          </td>
        </tr>
      )}
    </tbody>
  );
}

const Label = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid gap-1">
    <span aria-hidden className="text-muted-foreground text-xs">
      {label}
    </span>
    {children}
  </div>
);

/** The same new issue on a phone, one field under the other. */
export function NewIssueForm({ onDone, ...props }: Props & { onDone: () => void }) {
  const n = useNewIssue({ ...props, onSaved: (y) => (props.onSaved(y), onDone()) });
  return (
    <div className="grid gap-3" onKeyDown={enterSaves(n)}>
      <Label label="Student">
        <StudentField n={n} onOpen={props.onOpen} inline />
      </Label>
      <div className="grid grid-cols-2 gap-3">
        <Label label="WhatsApp">
          <input {...text(n, "phone", { placeholder: "Number", "aria-label": "WhatsApp number", inputMode: "tel", maxLength: 30 })} className={FIELD} />
        </Label>
        <Label label="Student ID">
          <input {...text(n, "student_no", { placeholder: "If any", "aria-label": "Student ID", inputMode: "numeric", maxLength: 10 })} className={FIELD} />
        </Label>
        <Label label="Category">
          <KindPick field="kind" kind={n.draft.kind} label="Category" open={n.kindOpen} onOpenChange={n.setKindOpen} onPick={(kind) => n.set({ kind })} focusAfter={() => focus("details")} className="h-10 px-2 text-base" />
        </Label>
        <Label label="Exam year">
          <YearPick n={n} years={props.years} className={cn(FIELD, "text-left")}>
            {n.year ?? "Choose"}
          </YearPick>
        </Label>
      </div>
      <Label label="Issue">
        <input {...text(n, "details", { placeholder: "What is wrong", "aria-label": "Issue", list: "new-issue-words", maxLength: 1000 })} className={FIELD} />
        <datalist id="new-issue-words">
          {n.words.map((w) => (
            <option key={w} value={w} />
          ))}
        </datalist>
      </Label>
      <Label label="Assigned to">
        <HolderPick holder={n.holder} team={props.setup.team} me={props.me} label="Assigned to" onPick={(holder) => n.set({ holder })} className="border-input bg-background h-10 rounded-md border px-2" />
      </Label>
      <p role="status" className="min-h-4 text-xs">
        {n.problem ? <span className="text-destructive">{n.problem}</span> : <Already n={n} onOpen={props.onOpen} />}
      </p>
      <div className="flex justify-end">
        <Btn tone="main" onClick={n.save} className="h-10 px-5">
          Save
        </Btn>
      </div>
    </div>
  );
}

export const wordsOf = (i: Pick<Issue, "details" | "tutes" | "kind">) => issueText(i) || KIND[i.kind].label;
