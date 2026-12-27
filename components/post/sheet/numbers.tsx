"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { CheckIcon, MessageCircleIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { SOFT } from "@/components/paper/kit";
import type { SheetParcel } from "@/components/post/sheet/parcel";
import { TRACKING_NUMBER } from "@/lib/core/validation";
import { feeWhatsAppUrl } from "@/lib/fees/templates";
import { cleanNumber, trackingMessage } from "@/lib/post/posting-sheet";

const BarcodeScanButton = dynamic(() => import("@/components/post/barcode-scanner").then((m) => m.BarcodeScanButton), { ssr: false });

/** Null when the number is fine, else what to do about it. */
export const numberProblem = (code: string) =>
  TRACKING_NUMBER.test(code) ? null : "Use the 13 characters like BA123456789LK, or the 6 digit reference.";

const BARS = Array.from({ length: 44 }, (_, i) => i);

/** Stripes that differ for each number. A picture of a barcode, not a readable one. */
function Bars({ code }: { code: string }) {
  const wide = BARS.map((i) => 1 + ((code.charCodeAt(i % code.length) * (i + 3)) % 4) * 0.8);
  const from = wide.map((_, i) => wide.slice(0, i).reduce((x, w, j) => x + w + 1.5 + ((j * 7) % 3) * 0.7, 0));
  return (
    <motion.svg
      viewBox="0 0 190 34"
      preserveAspectRatio="none"
      aria-hidden
      initial={{ clipPath: "inset(0 100% 0 0)" }}
      animate={{ clipPath: "inset(0 0% 0 0)" }}
      transition={{ duration: 0.4 }}
    >
      {wide.map((w, i) => (
        <rect key={i} x={from[i]} width={w} height="34" />
      ))}
    </motion.svg>
  );
}

/** Opens WhatsApp with the tracking message ready. Only coordinators get the details it needs. */
export function SendNumber({ parcel, month, onSent }: { parcel: SheetParcel; month: string; onSent: (id: string) => void }) {
  if (!parcel.info || !parcel.tracking_no || !["handed_over", "delivered"].includes(parcel.status)) return null;
  if (!parcel.info.whatsapp) return <span className="ps-q text-[13px]">No mobile</span>;
  return (
    <a
      className="ps-send"
      href={feeWhatsAppUrl(parcel.info.whatsapp, trackingMessage(parcel.info, month, parcel.tracking_no))}
      target="_blank"
      rel="noreferrer"
      aria-label={`${parcel.sent_wa ? "Send again" : "Send"} the number for ${parcel.code} on WhatsApp`}
      onClick={() => !parcel.sent_wa && onSent(parcel.id)}
    >
      {parcel.sent_wa ? <CheckIcon aria-hidden /> : <MessageCircleIcon aria-hidden />}
      {parcel.sent_wa ? "Sent" : "Send"}
    </a>
  );
}

/** One parcel at a time: scan or type its number and the next parcel slides in. */
export function Numbers({
  now,
  left,
  parcels,
  recent,
  month,
  posted,
  onSave,
  onSkip,
  onSent,
  onBack,
}: {
  now: SheetParcel | null;
  left: number;
  parcels: SheetParcel[];
  /** Saved a moment ago, newest first. */
  recent: SheetParcel[];
  month: string;
  posted: boolean;
  onSave: (id: string, code: string) => Promise<string | null>;
  onSkip: (id: string) => void;
  onSent: (id: string) => void;
  onBack: () => void;
}) {
  const [error, setError] = useState("");
  if (!now) {
    const withNumber = parcels.filter((p) => p.tracking_no);
    const unsent = withNumber.filter((p) => p.info?.whatsapp && !p.sent_wa).length;
    const list = withNumber.filter((p) => p.info);
    return (
      <div className="ps-b">
        <h2>{posted ? "Every number is saved" : "Every labelled parcel has its number"}</h2>
        <p className="ps-q">
          {!posted
            ? "Numbers can also be added after the post office has the parcels."
            : unsent
              ? `Send each student their number on WhatsApp. ${unsent} still to send.`
              : "Nothing is left to do on this sheet."}
        </p>
        {!posted && (
          <div className="ps-act">
            <button type="button" className="ps-link" onClick={onBack}>
              Back to the work
            </button>
          </div>
        )}
        {posted && list.length > 0 && (
          <ul className="ps-list max-h-[420px] overflow-y-auto">
            {list.map((p) => (
              <li key={p.id} style={{ contentVisibility: "auto", containIntrinsicSize: "auto none auto 46px" }}>
                <b>{p.code}</b>
                <span>
                  {p.name}
                  <small className="ps-n">{p.tracking_no}</small>
                </span>
                <SendNumber parcel={p} month={month} onSent={onSent} />
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  return (
    <div className="ps-b">
      <div className="ps-obj">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={now.id}
            className="ps-carton"
            initial={{ x: 220, opacity: 0, rotate: 3 }}
            animate={{ x: 0, opacity: 1, rotate: 0 }}
            exit={{ x: -240, opacity: 0, rotate: -4 }}
            transition={SOFT}
          >
            <span className="ps-tape" />
            <Card parcel={now} onSave={onSave} onError={setError} />
          </motion.div>
        </AnimatePresence>
      </div>
      <h2>Add this parcel&apos;s number</h2>
      <p className={error ? "ps-bad" : "ps-q"} role={error ? "alert" : undefined}>
        {error || "Scan it, or type it and press Enter. The next parcel comes by itself."}
      </p>
      <div className="ps-act">
        <span className="ps-q ps-n text-sm">{left === 1 ? "The last one" : `${left} to go`}</span>
        {left > 1 && (
          <button
            type="button"
            className="ps-link"
            onClick={() => {
              setError("");
              onSkip(now.id);
            }}
          >
            Skip this one
          </button>
        )}
        {!posted && (
          <button type="button" className="ps-link" onClick={onBack}>
            Back to the work
          </button>
        )}
      </div>
      {recent.length > 0 && (
        <ul className="ps-list">
          {recent.map((p) => (
            <li key={p.id}>
              <b>{p.code}</b>
              <span className="ps-n">
                {p.name}
                <small className="ps-n">{p.tracking_no}</small>
              </span>
              <SendNumber parcel={p} month={month} onSent={onSent} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Card({ parcel, onSave, onError }: { parcel: SheetParcel; onSave: (id: string, code: string) => Promise<string | null>; onError: (text: string) => void }) {
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Ready for the next scan. On phones it would open the keyboard over the parcel, so there a tap does it.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
  }, []);

  const save = async (raw: string) => {
    if (saved) return;
    const code = cleanNumber(raw);
    const problem = numberProblem(code);
    if (!problem) {
      setSaved(code);
      const refused = await onSave(parcel.id, code);
      if (!refused) return onError("");
      setSaved(null);
      onError(refused);
    } else onError(problem);
    setValue(code);
    setWrong(true);
    requestAnimationFrame(() => input.current?.select());
  };

  return (
    <form
      className="ps-label"
      onSubmit={(e) => {
        e.preventDefault();
        void save(value);
      }}
    >
      <div className="ps-to">
        To <span className="ps-letter">{parcel.code}</span>
      </div>
      <b>{parcel.name}</b>
      <p>{[parcel.address, parcel.city].filter(Boolean).join("\n")}</p>
      <p className="ps-n">{[parcel.phone1, parcel.phone2].filter(Boolean).join(" / ")}</p>
      <div className="ps-code">
        {saved ? (
          <Bars code={saved} />
        ) : (
          <>
            <input
              ref={input}
              value={value}
              placeholder="Tracking number"
              aria-label={`Tracking number for ${parcel.code}, ${parcel.name}`}
              aria-invalid={wrong}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              maxLength={30}
              onChange={(e) => {
                setValue(e.target.value);
                if (wrong) {
                  setWrong(false);
                  onError("");
                }
              }}
            />
            <BarcodeScanButton label={`Scan the number for ${parcel.code}`} onResult={(code) => void save(code)} />
          </>
        )}
      </div>
      {saved && <motion.span className="ps-beam" initial={{ left: "6%" }} animate={{ left: "92%" }} transition={{ duration: 0.45 }} />}
    </form>
  );
}
