"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Folder, FolderMark } from "@/components/paper/folder";
import { plural, useDesk } from "@/components/post/desk/context";
import { ChooseFiles } from "@/components/post/desk/lists";
import { BoxFill } from "@/components/post/desk/parts";
import { AskNew } from "@/components/post/desk/questions";
import { Back } from "@/components/post/desk/student";
import { archivePostCardAction, exportPostCardAction, savePostCardAction, savePostSetAction } from "@/lib/actions/post";
import { attempt } from "@/lib/core/action-result";
import { classCode, type BoxItem, type DeskLine } from "@/lib/post/desk";
import type { PostCardSummary } from "@/lib/post/queries";

/** One class: the box every student in it gets, its list, and its new students. */
export function ClassPage({ line, onFiles }: { line: DeskLine; onFiles: (files: File[], card: string) => void }) {
  const { act, canEdit, hues, month, open, rows, withDraft } = useDesk();
  const { card, students } = line;
  const [page, setPage] = useState<"new" | "name" | null>(null);
  const items = card.base.map((t) => ({ tute_id: t.tute_id, qty: t.qty }));
  const fresh = rows.filter((r) => r.card_id === card.id && r.new_student && !r.removed && !r.hold_reason);
  const save = (want: BoxItem[]) =>
    withDraft((draft_id) => savePostSetAction({ draft_id, card_id: card.id, kind: "base", month, items: want }));

  if (page === "new")
    return (
      <div className="ps-b">
        <AskNew q={{ rows: fresh, cardId: card.id }} onDone={() => setPage(null)} />
        <Back onClick={() => setPage(null)} />
      </div>
    );
  if (page === "name") return <FolderForm card={card} onDone={() => setPage(null)} />;

  if (!students)
    return (
      <div className="ps-b">
        <div className="ps-obj dk-one">
          <div className="w-52">
            <Folder hue={hues.get(card.id) ?? 255} name={card.name} books={card.base} />
          </div>
        </div>
        <h2>No list for {card.name} yet</h2>
        <p className="ps-q">
          {canEdit ? "Drop its file on the folder. If this class has nothing to post, leave it empty." : "Nothing is posted for this class until its list is here."}
        </p>
        {canEdit && (
          <div className="ps-act">
            <ChooseFiles onFiles={(files) => onFiles(files, card.id)}>Choose its file</ChooseFiles>
            <button type="button" className="ps-link" onClick={() => setPage("name")}>
              Name and code
            </button>
          </div>
        )}
      </div>
    );

  return (
    <div className="ps-b">
      <BoxFill
        key={card.id}
        items={items}
        save={`Save for ${plural(students, "student")}`}
        empty={card.class_id ? "Which tutes do these students get this month?" : "Everybody in this folder has their own box."}
        onSave={(want) =>
          void act(() => save(want), {
            say: `${card.name}: box saved`,
            // An empty set means "the class plan" again.
            undo: () => save(card.base_explicit ? items : []),
          })
        }
      />
      <h2 className="dk-after">{card.name}</h2>
      <ul className="ps-need">
        <li>
          <FolderMark hue={hues.get(card.id) ?? 255} full />
          <span>
            {plural(students, "student")}
            {card.file_name && <small className="truncate">{card.file_name}</small>}
          </span>
          <button type="button" className="ps-link" onClick={() => open({ kind: "students", card: card.id })}>
            See them
          </button>
        </li>
        {fresh.length > 0 && (
          <li>
            <i className="dk-dot" />
            <span>
              {plural(fresh.length, "new student")}
              <small>{card.extras.length ? `Also get ${card.extras.map((t) => t.name).join(", ")}` : "Nothing extra"}</small>
            </span>
            {canEdit && (
              <button type="button" className="ps-link" onClick={() => setPage("new")}>
                Change
              </button>
            )}
          </li>
        )}
      </ul>
      {canEdit && (
        <div className="ps-act">
          <ChooseFiles className="ps-link" onFiles={(files) => onFiles(files, card.id)}>
            Use a newer list
          </ChooseFiles>
          <ExportList card={card} />
          {card.base_explicit && card.class_id && (
            <button
              type="button"
              className="ps-link"
              onClick={() => void act(() => save([]), { say: `${card.name} follows the class plan again`, undo: () => save(items) })}
            >
              Use the class plan again
            </button>
          )}
          <button type="button" className="ps-link" onClick={() => setPage("name")}>
            Name and code
          </button>
        </div>
      )}
    </div>
  );
}

function ExportList({ card }: { card: PostCardSummary }) {
  const { month, withDraft } = useDesk();
  const save = async () => {
    const res = await attempt(() => withDraft((draft_id) => exportPostCardAction({ draft_id, card_id: card.id })));
    if (!res.ok) return void toast.error(res.error);
    // The mark at the start makes Excel read Sinhala and Tamil names correctly.
    const url = URL.createObjectURL(new Blob(["\ufeff", res.data!.csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${card.code || card.name} ${month} reviewed.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <button type="button" className="ps-link" onClick={() => void save()}>
      Save the checked list
    </button>
  );
}

/** Name and code of a class folder, or a new folder. */
export function FolderForm({ card, onDone }: { card?: PostCardSummary; onDone: () => void }) {
  const { act, batchId, busy, cards, hues } = useDesk();
  const [name, setName] = useState(card?.name ?? "");
  const [code, setCode] = useState(card?.code ?? "");
  const classes = [...new Map(cards.filter((c) => c.class_id).map((c) => [c.class_id!, c.class_name ?? c.name])).entries()];
  const [classId, setClassId] = useState<string | null>(card ? card.class_id : (classes[0]?.[0] ?? null));

  return (
    <form
      className="ps-b"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await act(
          () => savePostCardAction({ id: card?.id ?? null, batch_id: batchId, class_id: classId, name, code, ref_pattern: card?.ref_pattern ?? "" }),
          { say: card ? "Folder saved" : `${name} has a folder` },
        );
        if (ok) onDone();
      }}
    >
      <div className="ps-obj dk-one">
        <div className="w-44">
          <Folder hue={(card && hues.get(card.id)) ?? 255} name={name || "New folder"} books={card?.base ?? []} />
        </div>
      </div>
      <h2>{card ? "Name and code" : "A new class folder"}</h2>
      <p className="ps-q">{card ? "The code finds this class by itself when its file is dropped." : "For a second list of a class, such as full payment students."}</p>
      <div className="dk-form">
        <label>
          Name
          <input className="ps-field" value={name} required maxLength={120} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Code in the file
          <input
            className="ps-field"
            value={code}
            maxLength={20}
            placeholder={classCode(name) || "27GR"}
            autoCapitalize="characters"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9.]/g, ""))}
          />
        </label>
        {!card && classes.length > 0 && (
          <fieldset>
            <legend>Which class is it for?</legend>
            <div className="dk-which">
              {classes.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={classId === id} onClick={() => setClassId(id)}>
                  {label}
                </button>
              ))}
              <button type="button" aria-pressed={classId === null} onClick={() => setClassId(null)}>
                No class, every box is different
              </button>
            </div>
          </fieldset>
        )}
      </div>
      <div className="ps-act">
        <button type="submit" className="ps-pill" disabled={busy || !name.trim()}>
          {card ? "Save" : "Add the folder"}
        </button>
        <button type="button" className="ps-link" onClick={onDone}>
          Back
        </button>
      </div>
      {card && <PutAway card={card} onDone={onDone} />}
    </form>
  );
}

function PutAway({ card, onDone }: { card: PostCardSummary; onDone: () => void }) {
  const { act, busy } = useDesk();
  const put = (archived: boolean) => archivePostCardAction({ id: card.id, archived });
  return (
    <button
      type="button"
      className="ps-link mt-5"
      disabled={busy}
      onClick={async () => (await act(() => put(true), { say: `${card.name} is put away`, undo: () => put(false) })) && onDone()}
    >
      Put this folder away
    </button>
  );
}

/** Folders that were put away. */
export function OldFolders({ onBack }: { onBack: () => void }) {
  const { act, busy, cards, hues } = useDesk();
  const old = cards.filter((c) => c.archived);
  return (
    <div className="ps-b">
      <h2>Folders put away</h2>
      <ul className="ps-need">
        {old.map((c) => (
          <li key={c.id}>
            <FolderMark hue={hues.get(c.id) ?? 255} full={false} />
            <span>{c.name}</span>
            <button type="button" className="ps-link" disabled={busy} onClick={() => void act(() => archivePostCardAction({ id: c.id, archived: false }), { say: `${c.name} is back` })}>
              Bring back
            </button>
          </li>
        ))}
        {!old.length && <li className="ps-q">None</li>}
      </ul>
      <Back onClick={onBack} />
    </div>
  );
}

