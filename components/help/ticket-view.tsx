"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIcon, CopyIcon, StarIcon } from "lucide-react";
import type { HelpTicket } from "@/lib/help/types";
import { KIND_TINT } from "@/lib/issues/tint";
import { cn } from "@/lib/utils";
import { FIELD, FOCUS, MAIN, SOFT, useHelp } from "./frame";
import { rememberTicket } from "./my-tickets";

const STEPS = ["pending", "in_progress", "resolved"] as const;
/** Two round bites at the line where a paper ticket is torn. */
const bite = (x: string) => `radial-gradient(circle 9px at ${x} 5.5rem, transparent 97%, #000)`;
const STUB = { maskImage: `${bite("0")}, ${bite("100%")}`, maskComposite: "intersect" } as const;

export function TicketView({ link, ticket, photoLost }: { link: string; ticket: HelpTicket; photoLost: boolean }) {
  const { t, kinds } = useHelp();
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  useEffect(() => rememberTicket({ ticket: ticket.ticket, link }), [ticket.ticket, link]);

  const at = STEPS.indexOf(ticket.status);
  const dates = [ticket.received, ticket.working, ticket.resolved];
  const day = (iso: string) => `${t.months[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
  const answer = async (body: { stars: number } | { again: string }): Promise<boolean> => {
    try {
      const res = await fetch(`/api/help/${link}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (res.ok) router.refresh();
      return res.ok;
    } catch {
      return false;
    }
  };

  return (
    <>
      <h1 className="text-xl font-medium">{at === 2 ? t.done : t.got}</h1>

      <div style={STUB} className={cn("mt-5 rounded-xl", KIND_TINT[ticket.kind])}>
        <div className="flex h-22 items-center justify-between gap-2 pr-3 pl-5">
          <div>
            <p className="text-sm">{t.number}</p>
            <p className="text-2xl leading-tight font-medium tabular-nums">{ticket.ticket}</p>
          </div>
          <button
            type="button"
            aria-label={copied ? t.copied : t.copy}
            onClick={() => void navigator.clipboard.writeText(ticket.ticket).then(() => setCopied(true), () => {})}
            className={cn("grid size-11 place-items-center rounded-lg transition-colors hover:bg-current/10", FOCUS)}
          >
            {copied ? <CheckIcon className="size-5" /> : <CopyIcon className="size-5" />}
          </button>
        </div>
        <div className="mx-5 border-t border-dashed border-current/40 py-3.5">
          <p>{kinds[ticket.kind]}</p>
          {ticket.words && <p className="text-foreground mt-0.5 break-words whitespace-pre-line">{ticket.words}</p>}
        </div>
      </div>

      {photoLost && <p role="alert" className="text-destructive mt-4">{t.photoLost}</p>}

      <ol className="mt-7">
        {STEPS.map((step, i) => {
          const reached = i <= at;
          const date = dates[i];
          return (
            <li key={step} aria-current={i === at ? "step" : undefined} className="relative flex gap-3 pb-5 last:pb-0">
              {i < 2 && <span aria-hidden className={cn("absolute top-6 bottom-0 left-[11px] w-0.5", i < at ? "bg-emerald-600 dark:bg-emerald-500" : "bg-border")} />}
              <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2", reached ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-black" : "border-border")}>
                {reached && <CheckIcon className="size-3.5" strokeWidth={3} />}
              </span>
              <span className={cn("flex-1", reached ? i === at && "font-medium" : "text-muted-foreground")}>{t.steps[step]}</span>
              {reached && date && <span className="text-muted-foreground text-sm leading-6 tabular-nums">{day(date)}</span>}
            </li>
          );
        })}
      </ol>

      {ticket.waybill && (
        <p className="mt-6">
          <span className="text-muted-foreground block text-sm">{t.waybill}</span>
          <span className="tabular-nums select-all">{ticket.waybill}</span>
        </p>
      )}

      {at === 2 ? (
        <>
          <Stars given={ticket.stars} onSend={(stars) => answer({ stars })} />
          <Again onSend={(again) => answer({ again })} />
        </>
      ) : (
        <p className="text-muted-foreground mt-7">{t.save}</p>
      )}
      <Another />
    </>
  );
}

function Stars({ given, onSend }: { given: number | null; onSend: (stars: number) => Promise<boolean> }) {
  const { t } = useHelp();
  const [stars, setStars] = useState(0);
  const [state, setState] = useState<"busy" | "failed" | null>(null);
  const shown = given ?? stars;
  return (
    <section className="mt-7 rounded-xl bg-amber-400/15 px-4 py-3.5">
      <fieldset disabled={given !== null || state === "busy"}>
        <legend className="float-left mb-1 w-full">{given ? t.thanks : t.rate}</legend>
        <div className="clear-left -ml-2 flex">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className={given === null ? "cursor-pointer" : undefined}>
              <input type="radio" name="stars" checked={shown === n} onChange={() => setStars(n)} className="peer sr-only" aria-label={t.star(n)} />
              <span className="peer-focus-visible:ring-ring grid size-12 place-items-center rounded-lg peer-focus-visible:ring-2">
                <StarIcon className={cn("size-8 transition-colors", n <= shown ? "fill-amber-400 text-amber-500" : "text-muted-foreground/60")} strokeWidth={1.5} />
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {given === null && stars > 0 && (
        <button
          type="button"
          disabled={state === "busy"}
          className={cn(MAIN, "mt-2")}
          onClick={() => {
            setState("busy");
            void onSend(stars).then((ok) => setState(ok ? "busy" : "failed"));
          }}
        >
          {state === "busy" ? t.sending : t.rateSend}
        </button>
      )}
      {state === "failed" && <p role="alert" className="text-destructive mt-2 text-sm">{t.tryAgain}</p>}
    </section>
  );
}

function Again({ onSend }: { onSend: (words: string) => Promise<boolean> }) {
  const { t } = useHelp();
  const [words, setWords] = useState<string | null>(null);
  const [state, setState] = useState<"busy" | "failed" | null>(null);
  return (
    <section className="mt-7">
      <p className="text-muted-foreground">{t.still}</p>
      {words === null ? (
        <button type="button" className={cn(SOFT, "mt-2")} onClick={() => setWords("")}>
          {t.again}
        </button>
      ) : (
        <form
          className="mt-2 grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!words.trim() || state === "busy") return;
            setState("busy");
            void onSend(words.trim()).then((ok) => !ok && setState("failed"));
          }}
        >
          <textarea autoFocus rows={3} maxLength={1000} aria-label={t.againHint} placeholder={t.againHint} value={words} onChange={(e) => setWords(e.target.value)} className={cn(FIELD, "py-2")} />
          {state === "failed" && <p role="alert" className="text-destructive text-sm">{t.tryAgain}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className={cn(SOFT, "border-transparent bg-transparent")} onClick={() => setWords(null)}>
              {t.againLeave}
            </button>
            <button type="submit" disabled={!words.trim() || state === "busy"} className={MAIN}>
              {state === "busy" ? t.sending : t.send}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function Another() {
  const { t } = useHelp();
  return (
    <p className="mt-8 border-t pt-4">
      <Link href="/" className={cn("inline-flex min-h-11 items-center rounded underline underline-offset-4", FOCUS)}>
        {t.another}
      </Link>
    </p>
  );
}

export function NoTicket() {
  const { t } = useHelp();
  return (
    <>
      <h1 className="text-xl font-medium">{t.noneTitle}</h1>
      <p className="text-muted-foreground mt-1">{t.noneText}</p>
      <Another />
    </>
  );
}
