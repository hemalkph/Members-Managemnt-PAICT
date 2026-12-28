"use client";

import { useRef } from "react";
import Link from "next/link";
import { FolderMark } from "@/components/paper/folder";
import { plural, useDesk } from "@/components/post/desk/context";
import { Pile } from "@/components/post/sheet/parcels";
import type { DeskLine } from "@/lib/post/desk";
import type { PostPreview } from "@/lib/post/contents";

/** Everything is answered: say once what starts now, then start. */
export function Start({
  preview,
  lines,
  held,
  shortages,
  topUp,
  onStart,
}: {
  preview: PostPreview;
  lines: DeskLine[];
  held: number;
  shortages: { name: string; short: number }[];
  topUp: boolean;
  onStart: (requestId: string) => void;
}) {
  const { busy, canEdit, hues, open } = useDesk();
  const { parcels, books } = preview.totals;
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
            ? `${plural(books, "tute")} in all. Start packing, and the packing team sees this sheet.`
            : "Somebody who prepares Speed Post starts the packing."}
      </p>
      {canEdit && !shortages.length && (
        <div className="ps-act">
          <button type="button" className="ps-pill" disabled={busy} onClick={start}>
            Start packing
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
        {!topUp && missing.length > 0 && (
          <li>
            <FolderMark hue={(missing.length === 1 && hues.get(missing[0].card.id)) || 255} full={false} />
            <span>
              No list for {missing.slice(0, 3).map((l) => l.card.name).join(", ")}
              {missing.length > 3 && ` and ${missing.length - 3} more`}
              <small>They can go on a top-up sheet later</small>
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
