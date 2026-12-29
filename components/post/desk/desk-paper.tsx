"use client";

import type { ReactNode } from "react";
import { PlusIcon } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import { SlidingNumber } from "@/components/animate-ui/components/texts/sliding-number";
import { FolderMark } from "@/components/paper/folder";
import { Booklet, PenTick } from "@/components/paper/kit";
import { plural, useDesk } from "@/components/post/desk/context";
import { Pile } from "@/components/post/sheet/parcels";
import { RoundTabs } from "@/components/post/sheet/rounds";
import { whereSent, type DeskLine } from "@/lib/post/desk";
import type { RoundTab } from "@/lib/post/posting-sheet";

const todo = (l: DeskLine, month: string) =>
  l.stage === "ask"
    ? plural(l.questions.length, "question")
    : l.stage === "list"
      ? "No list yet"
      : l.stage === "tutes"
        ? "Choose the tutes"
        : !l.sent.length
          ? "Ready"
          : l.sent.length === l.students
            ? `All ${l.students} are ${whereSent(l.sent, month)}`
            : `Ready, ${l.sent.length} ${l.sent.length === 1 ? "is" : "are"} ${whereSent(l.sent, month)}`;

/** The posting sheet before packing: a folder per class that fills when its list lands on it. */
export function DeskPaper({
  tabs,
  month,
  corner,
  lines,
  marked,
  arrived,
  over,
  specials,
  oneMore,
  onOpen,
  onSpecials,
  onOneMore,
  parcels,
  toCheck,
  start,
}: {
  tabs: RoundTab[];
  month: string;
  corner: ReactNode;
  lines: DeskLine[];
  marked: string | null;
  /** Students in lists that were just saved, until the page has read them back. */
  arrived: Map<string, number>;
  over: string | null;
  specials: number;
  oneMore: boolean;
  onOpen: (card: string) => void;
  onSpecials: () => void;
  onOneMore: () => void;
  parcels: number;
  toCheck: number;
  /** Set when packing can start. */
  start: (() => void) | null;
}) {
  const { canEdit, hues, month: now } = useDesk();
  return (
    <LayoutGroup id="posting-sheet">
      <div className="ps-top">
        <RoundTabs tabs={tabs} here="draft" />
        <div className="ps-corner">{corner}</div>
      </div>
      <div className="ps-paper">
        <div className="ps-holes" />
        <div className="ps-in">
          <div className="ps-head">
            <h2>Posting sheet</h2>
            <span className="ps-red">{month}</span>
          </div>
          <div className="ps-cols" aria-hidden>
            <span>List</span>
            <span>Ready</span>
          </div>
          <ul className="ps-lines">
            {lines.map((l) => {
              const { card } = l;
              const students = l.students || (arrived.get(card.id) ?? 0);
              const text = !l.students && students ? "Just in" : todo(l, now);
              const books = card.base;
              const toSend = students - l.sent.length;
              return (
                <li key={card.id} data-drop={card.id}>
                    <button
                      type="button"
                      className="ps-row dk-row"
                      aria-current={marked === card.id ? "step" : undefined}
                      aria-label={`${card.name}, ${students ? plural(students, "student") : "no list"}, ${text}`}
                      data-over={over === card.id ? "" : undefined}
                      onClick={() => onOpen(card.id)}
                    >
                      {marked === card.id && <motion.span layoutId="mark" className="ps-mark" transition={{ type: "spring", stiffness: 260, damping: 30 }} />}
                      <span className="ps-letter">
                        <FolderMark hue={hues.get(card.id) ?? 255} full={students > 0} over={over === card.id} />
                      </span>
                      <span className="ps-who">
                        <b>{card.name}</b>
                        <span className="ps-do" data-ready={l.stage === "ready" ? "" : undefined} data-quiet={l.stage === "list" && !students ? "" : undefined}>
                          {text}
                        </span>
                      </span>
                      <span className="ps-books">
                        {books.slice(0, books.length > 4 ? 3 : 4).map((b) => (
                          <Booklet key={b.tute_id} code={b.code ?? ""} name={b.name} width={29} plain />
                        ))}
                        {books.length > 4 && <small>+{books.length - 3}</small>}
                      </span>
                      <span className="ps-count ps-n">{students ? toSend : ""}</span>
                      <span className="ps-check">
                        <PenTick on={students > 0} />
                      </span>
                      <span className="ps-check">
                        <PenTick on={l.stage === "ready"} />
                      </span>
                    </button>
                </li>
              );
            })}
            {specials > 0 && (
              <li>
                <button type="button" className="ps-row dk-row" aria-label={`Different boxes, ${plural(specials, "parcel")}`} onClick={onSpecials}>
                  <span className="ps-letter">
                    <svg viewBox="0 0 30 25" className="dk-gift" aria-hidden>
                      <path d="M3 9 11 4H27L19 9Z" fill="oklch(.8 .075 72)" />
                      <path d="M3 9H19V23H3Z" fill="oklch(.71 .085 68)" />
                      <path d="M19 9 27 4V18L19 23Z" fill="oklch(.61 .08 65)" />
                    </svg>
                  </span>
                  <span className="ps-who">
                    <b>Different boxes</b>
                    <span className="ps-do" data-quiet="">
                      Packed one by one
                    </span>
                  </span>
                  <span className="ps-books" />
                  <span className="ps-count ps-n">{specials}</span>
                </button>
              </li>
            )}
            {oneMore && canEdit && (
              <li>
                <button type="button" className="dk-extra" onClick={onOneMore}>
                  <PlusIcon className="size-4" aria-hidden />
                  One more parcel
                </button>
              </li>
            )}
          </ul>
          <div className="ps-foot">
            <dl>
              <dt>Parcels</dt>
              <dd>
                <SlidingNumber number={parcels} className="font-sans" />
              </dd>
              <dt>To check</dt>
              <dd>
                <SlidingNumber number={toCheck} className="font-sans" />
              </dd>
            </dl>
            <div className="ps-spot dk-spot">
              {parcels ? (
                <button type="button" disabled={!start} aria-label={start ? "Start packing" : `${plural(parcels, "parcel")} so far`} onClick={start ?? undefined}>
                  <Pile count={parcels} width={46} />
                </button>
              ) : (
                <span className="ps-dashed">Parcels pile up here</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </LayoutGroup>
  );
}
