"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { SearchIcon } from "lucide-react";
import { Booklet } from "@/components/paper/kit";
import { useTuteDesk } from "@/components/tutes/desk/context";
import { findTuteStudentsAction, type FoundTuteStudent } from "@/lib/actions/tutes";
import { attempt } from "@/lib/core/action-result";

/** One box for both questions at the table: which class is this student in, and how many of this tute are left? */
export function FindBox() {
  const { go, hues, left, month, openTute, tutes } = useTuteDesk();
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ q: string; students: FoundTuteStudent[]; error?: string } | null>(null);
  const q = text.trim();
  useEffect(() => {
    if (q.length < 2) return;
    let old = false;
    const wait = setTimeout(async () => {
      const res = await attempt(() => findTuteStudentsAction(month, q));
      if (!old) setFound(res.ok ? { q, students: res.data ?? [] } : { q, students: [], error: res.error });
    }, 250);
    return () => {
      old = true;
      clearTimeout(wait);
    };
  }, [q, month]);
  const own = q ? [...tutes.values()].filter((t) => `${t.code} ${t.name}`.toLowerCase().includes(q.toLowerCase())).slice(0, 4) : [];
  const students = found && q.length > 1 ? found.students : [];
  const looking = q.length > 1 && found?.q !== q;
  const pick = (fn: () => void) => () => {
    setText("");
    fn();
  };
  return (
    <div className="ps-find" data-at="find" onKeyDown={(e) => e.key === "Escape" && setText("")}>
      <label>
        <SearchIcon className="size-4 shrink-0" aria-hidden />
        <input value={text} placeholder="Student or tute" aria-label="Find a student or a tute" autoComplete="off" onChange={(e) => setText(e.target.value)} />
      </label>
      {q && (
        <ul>
          {own.map((t) => (
            <li key={t.tute_id}>
              <button type="button" onClick={pick(() => openTute("find", t.tute_id))}>
                <span className="tt-found">
                  <Booklet code={t.code} name={t.name} cover={t.cover} width={24} plain />
                  {t.name}
                </span>
                <span className="ps-q ps-n">{t.status === "not_counted" ? "not counted" : `${left(t.tute_id)} left`}</span>
              </button>
            </li>
          ))}
          {students.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={pick(() => go({ class: s.classId, find: s.name }))}>
                <span className="tt-found">
                  <i className="tt-hue" style={{ "--h": hues.get(s.classId) ?? 255 } as CSSProperties} />
                  {s.name}
                </span>
                <span className="ps-q">{s.className}</span>
              </button>
            </li>
          ))}
          {!own.length && !students.length && (
            <li>
              <p className="ps-q">{looking ? "Looking" : found?.error || (q.length < 2 ? "Type one more letter." : `Nobody and nothing called “${q}”.`)}</p>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
