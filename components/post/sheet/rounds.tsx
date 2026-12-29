import type { CSSProperties } from "react";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { monthLabel } from "@/lib/core/month";
import { trayCode } from "@/lib/post/contents";
import type { RoundTab } from "@/lib/post/posting-sheet";
import type { PostSent } from "@/lib/post/queries";
import { slotCode } from "@/lib/post/sheets";
import "./sheet.css";

/** A round keeps one colour everywhere: its tab, its questions and its students. */
const INK = ["oklch(.47 .15 262)", "oklch(.56 .16 45)", "oklch(.5 .12 160)", "oklch(.52 .17 330)", "oklch(.5 .13 210)"];

export function Seal({ no }: { no: number }) {
  return (
    <span className="ps-seal" style={{ "--round": INK[(no - 1) % INK.length] } as CSSProperties} aria-hidden>
      {no}
    </span>
  );
}

/** The parcel a student had in an earlier round: its seal and code. */
export function EarlierCode({ sent, month }: { sent: Pick<PostSent, "round_no" | "month" | "tray" | "slot">; month: string }) {
  return (
    <span className="ps-earlier">
      <span className="sr-only">Round {sent.round_no}</span>
      <Seal no={sent.round_no} />
      {sent.month !== month && `${monthLabel(sent.month, "short")} `}
      {sent.tray && sent.slot ? slotCode(trayCode(sent.round_no, sent.tray), sent.slot) : null}
    </span>
  );
}

/** The month's rounds, sticking out above the paper. */
export function RoundTabs({ tabs, here }: { tabs: RoundTab[]; here: string }) {
  return (
    <nav className="ps-tabs" aria-label="Rounds this month">
      {tabs.map((t) => {
        const text = (
          <>
            {t.says ? <Seal no={t.no} /> : <PlusIcon className="size-4 shrink-0" aria-hidden />}
            <span>
              <b>Round {t.no}</b>
              {t.says && <small>{t.says}</small>}
            </span>
          </>
        );
        return t.id === here ? (
          <span key={t.id} aria-current="page">
            {text}
          </span>
        ) : (
          <Link key={t.id} href={t.href} data-next={t.says ? undefined : ""} aria-label={t.says ? undefined : `Start round ${t.no}`}>
            {text}
          </Link>
        );
      })}
    </nav>
  );
}
