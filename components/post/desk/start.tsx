"use client";

import { useRef } from "react";
import Link from "next/link";
import { FolderMark } from "@/components/paper/folder";
import { plural, useDesk } from "@/components/post/desk/context";
import { Pile } from "@/components/post/sheet/parcels";
import { Seal } from "@/components/post/sheet/rounds";
import { whereSent, type DeskLine } from "@/lib/post/desk";
import type { PostPreview } from "@/lib/post/contents";
import type { PostSent } from "@/lib/post/queries";

/** Everything is answered: say once what starts now, then start. */
export function Start({
  preview,
  lines,
  held,
  shortages,
  onStart,
}: {
  preview: PostPreview;
  lines: DeskLine[];
  held: number;
  shortages: { name: string; short: number }[];
  onStart: (requestId: string) => void;
}) {
  const { before, busy, canEdit, hues, month, open, round, rows, sent } = useDesk();
  const { parcels, books } = preview.totals;
  // A student on two lists is one student.
  const people = (test: (s: PostSent) => boolean) => {
    const on = rows.filter((r) => !r.removed && !r.hold_reason && sent.has(r.id) && test(sent.get(r.id)!));
    const ids = new Set(on.map((r) => r.id));
    return on.filter((r) => !r.twins.some((t) => ids.has(t.id) && t.id < r.id));
  };
  const already = people((s) => !s.more);
  const more = people((s) => !s.covered);
  const missing = lines.filter((l) => l.stage === "list" && !l.card.archived);
  // The same contents keep the same request, so pressing again after a lost connection never starts twice.
  const request = useRef<{ fingerprint: string; id: string }>(undefined);
  const start = () => {
    if (request.current?.fingerprint !== preview.fingerprint) request.current = { fingerprint: preview.fingerprint, id: crypto.randomUUID() };
    onStart(request.current.id);
  };
  return (
    <div className="ps-b">
      <div className="ps-obj">
        <Pile count={parcels} />
      </div>
      <h2>{shortages.length ? "Not enough copies yet" : `${plural(parcels, "parcel")} ${parcels === 1 ? "is" : "are"} ready to pack`}</h2>
      <p className="ps-q">
        {shortages.length
          ? "Print or count these tutes in Tute stock first."
          : canEdit
            ? before.length
              ? `${before.length === 1 ? `Round ${before[0]} stays as it is, and its` : "The other rounds stay as they are, and the same"} packing team sees round ${round} too.`
              : `${plural(books, "tute")} in all. Start packing, and the packing team sees this sheet.`
            : "Somebody who prepares Speed Post starts the packing."}
      </p>
      {canEdit && !shortages.length && (
        <div className="ps-act">
          <button type="button" className="ps-pill" disabled={busy} onClick={start}>
            Start packing{before.length > 0 && ` round ${round}`}
          </button>
        </div>
      )}
      <ul className="ps-need">
        {shortages.map((s) => (
          <li key={s.name}>
            <i className="dk-dot" />
            <span>{s.name}</span>
            <span className="ps-n ps-bad !flex-none">{s.short} short</span>
          </li>
        ))}
        {already.length > 0 && (
          <li>
            <Seal no={sent.get(already[0].id)!.round_no} />
            <span>
              {plural(already.length, "student")} {already.length === 1 ? "is" : "are"} already {whereSent(already.map((r) => sent.get(r.id)!), month)}
              <small>Left out, so nobody gets the same tutes twice</small>
            </span>
            <button type="button" className="ps-link" onClick={() => open({ kind: "students", only: "sent" })}>
              See
            </button>
          </li>
        )}
        {more.length > 0 && (
          <li>
            <Seal no={sent.get(more[0].id)!.round_no} />
            <span>
              {plural(more.length, "student")} from {before.length === 1 ? `round ${before[0]}` : "earlier rounds"} {more.length === 1 ? "gets" : "get"} something new
              <small>Only the tutes they were not sent before</small>
            </span>
            <button type="button" className="ps-link" onClick={() => open({ kind: "students", only: "more" })}>
              See
            </button>
          </li>
        )}
        {!before.length && missing.length > 0 && (
          <li>
            <FolderMark hue={(missing.length === 1 && hues.get(missing[0].card.id)) || 255} full={false} />
            <span>
              No list for {missing.slice(0, 3).map((l) => l.card.name).join(", ")}
              {missing.length > 3 && ` and ${missing.length - 3} more`}
              <small>They can go in round {round + 1} later</small>
            </span>
          </li>
        )}
        {held > 0 && (
          <li>
            <i className="dk-dot" />
            <span>{plural(held, "student")} left out this month</span>
            <button type="button" className="ps-link" onClick={() => open({ kind: "students", only: "held" })}>
              See
            </button>
          </li>
        )}
      </ul>
      {shortages.length > 0 && (
        <div className="ps-act">
          <Link href="/admin/tutes" className="ps-pill">
            Open Tute stock
          </Link>
        </div>
      )}
    </div>
  );
}
