"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { RelativeTime } from "@/components/21st/relative-time";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { StepSheet } from "@/components/class-desk/step-sheet";
import { plural } from "@/components/marks/parts";
import { StudentSearch } from "@/components/marks/student-search";
import type { Desk } from "@/components/marks/use-desk";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { checkOnlineSheetAction, setAnswerSheetAction, type OnlineCheck, type OnlineReason } from "@/lib/actions/online-answers";
import type { Centre } from "@/lib/marks/details-queries";
import type { AnswerSheet, StudentLite } from "@/lib/marks/types";

const OFFLINE = { ok: false as const, error: "There is no connection. Try again." };

const WHY: Record<OnlineReason, string> = {
  name_differs: "This ID is saved under another name",
  unknown_id: "This ID is not saved",
  no_id: "No ID was given",
  no_file: "No answer file was uploaded",
};

/**
 * The online sheets of the exam's MCQ and SE & Essay papers. Checking a sheet shows who it would add
 * before anything is saved. An Operator keeps the links and decides the rows that need a look.
 */
export function OnlineCheckDialog({ desk, centres, onClose }: { desk: Desk; centres: Centre[]; onClose: () => void }) {
  const { me, config } = desk;
  const [check, setCheck] = useState<OnlineCheck | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <StepSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={check ? `Online ${check.part} answers` : "Online answers"}
      description="Check a paper's online sheet and add the students who wrote it online"
      className="sm:max-w-2xl"
    >
      {check ? (
        <CheckResult desk={desk} centres={centres} check={check} onBack={() => setCheck(null)} onClose={onClose} />
      ) : (
        <div className="grid gap-4">
          {desk.answerSheets.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {config.label} has no MCQ or SE &amp; Essay paper on the Papers page, so there is no sheet to check.
            </p>
          ) : (
            <ul className="divide-y rounded-xl border">
              {desk.answerSheets.map((s) => (
                <SheetRow
                  key={s.paperId}
                  sheet={s}
                  operator={me.operator}
                  onChecked={setCheck}
                  onError={setError}
                />
              ))}
            </ul>
          )}
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <p className="text-muted-foreground text-sm">
            The sheet is checked on its own every few minutes while the desk is open. Only students it is sure of are added.
          </p>
        </div>
      )}
    </StepSheet>
  );
}

function SheetRow({
  sheet,
  operator,
  onChecked,
  onError,
}: {
  sheet: AnswerSheet;
  operator: boolean;
  onChecked: (check: OnlineCheck) => void;
  onError: (error: string | null) => void;
}) {
  const [url, setUrl] = useState(sheet.url ?? "");
  const [kept, setKept] = useState(sheet.url ?? "");

  const save = async () => {
    onError(null);
    const res = await setAnswerSheetAction({ paperId: sheet.paperId, url }).catch(() => OFFLINE);
    if (!res.ok) {
      onError(res.error);
      return false;
    }
    setKept(url.trim());
    return true;
  };
  const run = async () => {
    onError(null);
    const res = await checkOnlineSheetAction({ paperId: sheet.paperId, save: false }).catch(() => OFFLINE);
    if (!res.ok || !res.data) {
      onError(res.ok ? "The sheet could not be read." : res.error);
      return false;
    }
    onChecked(res.data);
    return true;
  };

  return (
    <li className="grid gap-3 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span>{sheet.title}</span>
        <span className="text-muted-foreground text-sm">
          {sheet.checkedAt ? (
            <>
              Checked <RelativeTime at={sheet.checkedAt} />
            </>
          ) : kept ? (
            "Not checked yet"
          ) : (
            "No sheet yet"
          )}
        </span>
      </div>
      {operator && (
        <div className="flex gap-2">
          <Input
            aria-label={`Sheet link of ${sheet.title}`}
            inputMode="url"
            placeholder="Google sheet link"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="h-11 text-base md:h-9 md:text-sm"
          />
          {url.trim() !== kept && (
            <StatefulButton variant="outline" onClick={save} doneLabel="Kept">
              {url.trim() ? "Keep link" : "Remove link"}
            </StatefulButton>
          )}
        </div>
      )}
      {kept && url.trim() === kept && (
        <div>
          <StatefulButton onClick={run}>Check the sheet</StatefulButton>
        </div>
      )}
    </li>
  );
}

function CheckResult({
  desk,
  centres,
  check,
  onBack,
  onClose,
}: {
  desk: Desk;
  centres: Centre[];
  check: OnlineCheck;
  onBack: () => void;
  onClose: () => void;
}) {
  const { me, config } = desk;
  const [picks, setPicks] = useState<Map<number, StudentLite | { id: string; name: string; no: string | null }>>(new Map());
  const [choosing, setChoosing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const byId = useMemo(() => new Map(desk.rows.map((r) => [r.student.id, r])), [desk.rows]);
  const hallOf = (studentId: string) => centres.find((c) => c.id === byId.get(studentId)?.centreId)?.name;

  const added = check.rows.filter((r) => r.verdict === "added");
  const attached = check.rows.filter((r) => r.verdict === "attached");
  const same = check.rows.filter((r) => r.verdict === "same");
  const elsewhere = check.rows.filter((r) => r.verdict === "other_hall");
  const toAdd = added.length + picks.size;
  const toSave = toAdd + attached.length + elsewhere.length;

  const save = async () => {
    setError(null);
    const res = await checkOnlineSheetAction({
      paperId: check.paperId,
      save: true,
      picks: [...picks].map(([row, s]) => ({ row, student: s.id })),
    }).catch(() => OFFLINE);
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    await desk.reload();
    toast.success(
      res.data?.added ? `${plural(res.data.added, "student")} added to ${config.label}` : "Online answers kept with the marks",
    );
    onClose();
    return true;
  };

  const group = (title: string, note: string | null, items: OnlineCheck["rows"]) =>
    items.length > 0 && (
      <section className="grid gap-2">
        <h3 className="text-sm">
          {title} <span className="text-muted-foreground font-mono tabular-nums">{items.length}</span>
          {note && <span className="text-muted-foreground"> {note}</span>}
        </h3>
        <ul className="grid max-h-56 gap-1 overflow-y-auto">
          {items.map((r) => (
            <li key={r.row} className="flex min-h-9 items-baseline gap-3 text-sm">
              <span className="w-20 shrink-0 font-mono tabular-nums">{r.student.no ?? ""}</span>
              <span className="truncate">{r.student.name}</span>
              {r.count > 1 && <span className="text-muted-foreground shrink-0">sent {r.count} times, the newest is kept</span>}
              {r.verdict === "other_hall" && <span className="text-muted-foreground shrink-0">in {hallOf(r.student.id) ?? "another hall"}</span>}
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <div className="grid gap-5">
      <p className="text-sm">
        {plural(added.length, "new student")}, {plural(attached.length + elsewhere.length, "answer")} to keep with a mark,{" "}
        {plural(same.length, "student")} already in, {plural(check.look.length, "row")} to look at
      </p>
      {group("New", "added to the Online hall", added)}
      {group("Answer kept", "already on the exam", attached)}
      {group("In a physical hall", "they stay there, the online answer is kept too", elsewhere)}
      {check.look.length > 0 && (
        <section className="grid gap-2">
          <h3 className="text-sm">
            Needs a look <span className="text-muted-foreground font-mono tabular-nums">{check.look.length}</span>
            <span className="text-muted-foreground"> {me.operator ? "not added unless you choose the student" : "an Operator decides these"}</span>
          </h3>
          <ul className="grid gap-3">
            {check.look.map((l) => {
              const pick = picks.get(l.row);
              return (
                <li key={l.row} className="bg-card grid gap-2 rounded-xl border p-3 text-sm">
                  <div className="flex flex-wrap items-baseline gap-x-3">
                    <span className="font-mono tabular-nums">{l.sheet.no ?? "No ID"}</span>
                    <span>{l.sheet.name || "No name"}</span>
                    <span className="text-muted-foreground break-all">{l.sheet.email ?? ""}</span>
                  </div>
                  <p className="text-muted-foreground">
                    {WHY[l.reason]}
                    {l.suggest && (
                      <>
                        . It may be {l.suggest.name}
                        {l.suggest.no && <span className="font-mono tabular-nums"> {l.suggest.no}</span>}
                      </>
                    )}
                  </p>
                  {me.operator && l.reason !== "no_file" && (
                    <div className="flex flex-wrap items-center gap-2">
                      {pick ? (
                        <>
                          <span>
                            This is {pick.name}
                            {pick.no && <span className="font-mono tabular-nums"> {pick.no}</span>}
                          </span>
                          <Button
                            variant="ghost"
                            className="h-11 md:h-9"
                            onClick={() => setPicks((m) => new Map([...m].filter(([row]) => row !== l.row)))}
                          >
                            Undo
                          </Button>
                        </>
                      ) : (
                        <>
                          {l.suggest && (
                            <Button variant="outline" className="h-11 md:h-9" onClick={() => setPicks((m) => new Map(m).set(l.row, l.suggest!))}>
                              This is {l.suggest.name}
                            </Button>
                          )}
                          <Button variant="ghost" className="h-11 md:h-9" onClick={() => setChoosing(choosing === l.row ? null : l.row)}>
                            {l.suggest ? "Someone else" : "Choose the student"}
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                  {choosing === l.row && (
                    <div className="min-h-72">
                      <StudentSearch
                        ref={null}
                        autoFocus
                        students={desk.students}
                        rows={byId}
                        parts={config.parts}
                        centreName={(id) => centres.find((c) => c.id === id)?.name ?? ""}
                        canAdd={false}
                        onPick={(s) => {
                          desk.know(s);
                          setPicks((m) => new Map(m).set(l.row, s));
                          setChoosing(null);
                        }}
                        onAdd={() => {}}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        {toSave > 0 ? (
          <StatefulButton onClick={save} doneLabel="Saved">
            {toAdd ? `Add ${plural(toAdd, "student")}` : `Keep ${plural(toSave, "answer")}`}
          </StatefulButton>
        ) : (
          <Button onClick={onClose}>Nothing new, close</Button>
        )}
      </div>
    </div>
  );
}
