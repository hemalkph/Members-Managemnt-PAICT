"use client";

import { useId, useMemo, useState } from "react";
import { SearchIcon } from "lucide-react";
import { IndexBoxes } from "@/components/marks/index-boxes";
import { Badge } from "@/components/ui/badge";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import type { Choice, Choices, MarkFileRow, Match } from "@/lib/marks/import";
import { buildIndex, searchStudents } from "@/lib/marks/search";
import type { Part, StudentLite } from "@/lib/marks/types";

export type Matched = { row: MarkFileRow; match: Match };

/** The rows a person must decide. Nothing is chosen for them. */
export function MatchList({
  lines,
  students,
  parts,
  choices,
  twice,
  onChoose,
}: {
  lines: Matched[];
  students: ReadonlyMap<string, StudentLite>;
  parts: Part[];
  choices: Choices;
  twice: ReadonlyMap<number, number[]>;
  onChoose: (rowNo: number, choice: Choice) => void;
}) {
  const index = useMemo(() => buildIndex([...students.values()]), [students]);
  return (
    <ul className="divide-y rounded-xl border">
      {lines.map(({ row, match }) => {
        const choice = choices[row.rowNo];
        const other = twice.get(row.rowNo);
        return (
          <MatchRow
            key={row.rowNo}
            row={row}
            match={match}
            parts={parts}
            chosen={typeof choice === "object" ? students.get(choice.student) : undefined}
            choice={choice}
            problem={other ? `Row ${other.join(" and ")} has this student too` : null}
            find={(q) => searchStudents(index, q, 5)}
            onChoose={(c) => onChoose(row.rowNo, c)}
          />
        );
      })}
    </ul>
  );
}

function MatchRow({
  row,
  match,
  parts,
  chosen,
  choice,
  problem,
  find,
  onChoose,
}: {
  row: MarkFileRow;
  match: Match;
  parts: Part[];
  chosen: StudentLite | undefined;
  choice: Choice | undefined;
  problem: string | null;
  find: (q: string) => StudentLite[];
  onChoose: (choice: Choice) => void;
}) {
  const group = useId();
  const [q, setQ] = useState("");
  const who = row.name || row.no || row.email;
  const offered = [...match.students, ...(q.trim() ? find(q) : [])];
  const list = [...new Map([...offered, ...(chosen ? [chosen] : [])].map((s) => [s.id, s])).values()];
  const marks = parts
    .flatMap((p) => (typeof row.marks[p.id] === "number" ? [`${p.name} ${row.marks[p.id]}`] : []))
    .join(", ");

  const option = (value: Choice, on: boolean, body: React.ReactNode) => (
    <label className="hover:bg-muted/40 has-focus-visible:ring-ring/50 flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-1 transition-colors has-focus-visible:ring-[3px] md:min-h-9">
      <input
        type="radio"
        name={group}
        checked={on}
        onChange={() => onChoose(value)}
        className="accent-primary size-4 shrink-0 outline-none"
      />
      {body}
    </label>
  );

  return (
    <li>
      <fieldset className="grid gap-2 p-3 text-sm">
        <legend className="sr-only">Who is {who}</legend>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-2">
          <span className="text-muted-foreground font-mono text-xs tabular-nums">Row {row.rowNo}</span>
          <span className="font-medium">{who}</span>
          <span className="text-muted-foreground">{marks || "No marks"}</span>
          <Badge variant="secondary" className="ml-auto font-normal">
            {match.why}
          </Badge>
        </div>
        <div>
          {list.map((s) => (
            <div key={s.id}>
              {option(
                { student: s.id },
                chosen?.id === s.id,
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                  <IndexBoxes no={s.no} />
                  <span>{s.name}</span>
                  <span className="text-muted-foreground">
                    {[`${s.year} A/L`, s.district].filter(Boolean).join(", ")}
                  </span>
                </span>,
              )}
            </div>
          ))}
          {row.name && option("new", choice === "new", <span>Add {row.name} as a new student</span>)}
          {option("skip", choice === "skip", <span>Leave this row out</span>)}
        </div>
        <InputGroup className="h-11 md:h-9">
          <InputGroupAddon>
            <SearchIcon aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label={`Find another student for ${who}`}
            placeholder="Find another student"
            className="text-base md:text-sm"
          />
        </InputGroup>
        {problem && (
          <p role="alert" className="text-destructive px-2">
            {problem}
          </p>
        )}
      </fieldset>
    </li>
  );
}
