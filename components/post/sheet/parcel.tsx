"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { SearchIcon } from "lucide-react";
import { toast } from "sonner";
import type { StudioLabel } from "@/components/post/label-sheet";
import { numberProblem, SendNumber } from "@/components/post/sheet/numbers";
import { Box } from "@/components/post/sheet/parcels";
import { findPostParcelsAction, type FoundParcel } from "@/lib/actions/post";
import { attempt } from "@/lib/core/action-result";
import { monthLabel } from "@/lib/core/month";
import { canHaveNumber, cleanNumber } from "@/lib/post/posting-sheet";
import type { PostParcel, PostRoundLabel } from "@/lib/post/queries";
import { parseCodes } from "@/lib/post/sheets";

/** A parcel as the sheet knows it: its label, and for coordinators its messages and outcome. */
export type SheetParcel = PostRoundLabel & StudioLabel & { info?: PostParcel; sent_wa: boolean };

/** Where is a parcel? By name, code, phone or number. "/" goes to it from anywhere on the page. */
export function FindParcel({
  parcels,
  takenOut = [],
  placeholder = "Where is a parcel?",
  everywhere,
  onPick,
}: {
  parcels: (Pick<StudioLabel, "id" | "code" | "name" | "city" | "phone1" | "phone2" | "ref"> & { tracking_no?: string | null })[];
  takenOut?: PostParcel[];
  placeholder?: string;
  /** Offer to look through every month's sheets too. */
  everywhere?: boolean;
  onPick: (id: string) => void;
}) {
  const [text, setText] = useState("");
  const [older, setOlder] = useState<{ q: string; list: FoundParcel[] | null } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (t?.closest("input, textarea, select, [contenteditable=true]") || document.querySelector("[role=dialog], [role=alertdialog]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const q = text.trim().toLowerCase();
  // "a3", "A-3" and "A-003" all name the same parcel.
  const byCode = q ? new Set(parseCodes(q, parcels).ids) : null;
  const has = (...fields: (string | null | undefined)[]) => fields.some((f) => f?.toLowerCase().includes(q));
  const found = q ? parcels.filter((p) => byCode?.has(p.id) || has(p.name, p.code, p.phone1, p.phone2, p.tracking_no, p.ref)).slice(0, 8) : [];
  const out = q ? takenOut.filter((p) => has(p.name)).slice(0, 3) : [];
  const pick = (id: string) => {
    setText("");
    onPick(id);
  };
  const months = older?.q === q ? older : null;
  const lookEverywhere = async () => {
    setOlder({ q, list: null });
    const res = await attempt(() => findPostParcelsAction(q));
    if (!res.ok) {
      setOlder(null);
      return void toast.error(res.error);
    }
    const here = new Set(parcels.map((p) => p.id));
    setOlder({ q, list: res.data!.filter((p) => !here.has(p.id)) });
  };

  return (
    <div className="ps-find" onKeyDown={(e) => e.key === "Escape" && setText("")}>
      <label>
        <SearchIcon className="size-4 shrink-0" aria-hidden />
        <input
          ref={input}
          value={text}
          placeholder={placeholder}
          aria-label={`${placeholder} Search by name, code, phone or number`}
          aria-keyshortcuts="/"
          autoComplete="off"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !found[0]) return;
            e.preventDefault();
            pick(found[0].id);
          }}
        />
      </label>
      {q && (
        <ul>
          {found.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => pick(p.id)}>
                <span>
                  {p.name} <small className="ps-q">{p.city}</small>
                </span>
                <span className="ps-letter">{p.code}</span>
              </button>
            </li>
          ))}
          {out.map((p) => (
            <li key={p.id}>
              <div className="ps-q">
                <span>{p.name}</span>
                <span>Taken out</span>
              </div>
            </li>
          ))}
          {months?.list?.map((p) => (
            <li key={p.id}>
              <Link href={`/admin/post/${p.roundId}?parcel=${p.id}`} onClick={() => setText("")}>
                <span>
                  {p.name} <small className="ps-q">{p.tracking}</small>
                </span>
                <span className="ps-q">
                  {monthLabel(p.month, "short")}
                  {p.kind === "top_up" && ", top-up"}
                </span>
              </Link>
            </li>
          ))}
          {!found.length && !out.length && !months?.list?.length && (
            <li>
              <div className="ps-q">
                <span>
                  {months?.list ? "Nobody in any month" : "Nobody on this sheet"} for “{text.trim()}”
                </span>
              </div>
            </li>
          )}
          {everywhere && q.length > 2 && !months?.list && (
            <li>
              <button type="button" className="ps-q" disabled={Boolean(months)} onClick={() => void lookEverywhere()}>
                <span>{months ? "Looking" : "Look in every month"}</span>
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

const ENDED = { delivered: "Delivered", returned: "Came back", lost: "Lost" } as const;

/** One parcel: where it is now, and what can still be done with it. */
export function ParcelPage({
  parcel: p,
  month,
  risk,
  canLabel,
  canEdit,
  packing,
  busy,
  onNumber,
  onSent,
  onFixLabel,
  onOutcome,
  onTakeOut,
  onBack,
}: {
  parcel: SheetParcel;
  month: string;
  /** Why this one may come back. */
  risk?: string;
  canLabel: boolean;
  canEdit: boolean;
  packing: boolean;
  busy: boolean;
  onNumber: (id: string, code: string) => Promise<string | null>;
  onSent: (id: string) => void;
  onFixLabel: (id: string) => void;
  onOutcome: (id: string, status: "delivered" | "returned" | "lost") => void;
  onTakeOut: (id: string) => void;
  onBack: () => void;
}) {
  const [code, setCode] = useState(p.tracking_no ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const labelled = p.applied_rev === p.label_rev;
  const posted = ["handed_over", "delivered", "returned", "lost"].includes(p.status);
  const steps: [string, boolean][] = [
    [p.status === "planned" ? "Not packed yet" : "Packed", p.status !== "planned"],
    [labelled ? "Label on" : p.applied_rev ? "Label changed, print the new one" : "Label not on yet", labelled],
    [posted ? "Given to the post office" : "Not posted yet", posted],
    [p.tracking_no ? `Number ${p.tracking_no}` : "No number yet", Boolean(p.tracking_no)],
    ...(p.status in ENDED ? [[ENDED[p.status as keyof typeof ENDED], true] as [string, boolean]] : []),
  ];
  const takesNumber = canLabel && canHaveNumber(p);
  const clean = cleanNumber(code);

  return (
    <div className="ps-b">
      <div className="ps-obj !min-h-44">
        <Box width={170} label={labelled} code={p.code} />
      </div>
      <h2>{p.name}</h2>
      <p className="ps-q whitespace-pre-line">{[p.code, p.address, p.city].filter(Boolean).join("\n")}</p>
      <p className="ps-q ps-n">{[p.phone1, p.phone2].filter(Boolean).join(" / ")}</p>
      {risk && !posted && <p className="text-amber-700 dark:text-warning">May come back. {risk}</p>}
      <ol className="ps-line">
        {steps.map(([text, done]) => (
          <li key={text} data-done={done ? "" : undefined}>
            {text}
          </li>
        ))}
      </ol>
      {takesNumber && (
        <form
          className="ps-number"
          onSubmit={async (e) => {
            e.preventDefault();
            const problem = clean ? numberProblem(clean) : null;
            if (problem) return setError(problem);
            setSaving(true);
            setError((await onNumber(p.id, clean)) ?? "");
            setSaving(false);
          }}
        >
          <input
            className="ps-field font-mono uppercase"
            value={code}
            placeholder="Tracking number"
            aria-label="Tracking number"
            aria-invalid={Boolean(error)}
            autoComplete="off"
            spellCheck={false}
            maxLength={30}
            onChange={(e) => {
              setCode(e.target.value);
              setError("");
            }}
          />
          <button type="submit" className="ps-ghost" disabled={saving || clean === (p.tracking_no ?? "")}>
            Save
          </button>
        </form>
      )}
      {error && (
        <p className="ps-bad" role="alert">
          {error}
        </p>
      )}
      <div className="ps-act">
        <SendNumber parcel={p} month={month} onSent={onSent} />
        {canEdit && packing && (
          <>
            <button type="button" className="ps-ghost" onClick={() => onFixLabel(p.id)}>
              Fix the address
            </button>
            <button type="button" className="ps-ghost" disabled={busy} onClick={() => onTakeOut(p.id)}>
              Take out
            </button>
          </>
        )}
        {canEdit && (p.status === "handed_over" || p.status === "delivered") && (
          <>
            {p.status === "handed_over" && (
              <button type="button" className="ps-ghost" disabled={busy} onClick={() => onOutcome(p.id, "delivered")}>
                Delivered
              </button>
            )}
            <button type="button" className="ps-ghost" disabled={busy} onClick={() => onOutcome(p.id, "returned")}>
              Came back
            </button>
            <button type="button" className="ps-ghost" disabled={busy} onClick={() => onOutcome(p.id, "lost")}>
              Lost
            </button>
          </>
        )}
      </div>
      <div className="ps-act">
        <button type="button" className="ps-link" onClick={onBack}>
          Back to the work
        </button>
      </div>
    </div>
  );
}
