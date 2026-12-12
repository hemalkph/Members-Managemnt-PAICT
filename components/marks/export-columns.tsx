"use client";

import { Reorder, useDragControls } from "motion/react";
import { GripVerticalIcon, PlusIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ExportColumn } from "@/lib/marks/export";
import { tween } from "@/lib/motion";

type Known = ExportColumn & { label: string };

/** The columns of the file from left to right. They can be moved, renamed, taken out and added. */
export function ExportColumns({
  all,
  value,
  onChange,
}: {
  all: Known[];
  value: ExportColumn[];
  onChange: (columns: ExportColumn[]) => void;
}) {
  const label = new Map(all.map((c) => [c.key, c.label]));
  const move = (key: string, by: number) => {
    const from = value.findIndex((c) => c.key === key);
    const to = from + by;
    if (to < 0 || to >= value.length) return;
    const next = [...value];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  const free = all.filter((c) => !value.some((v) => v.key === c.key));

  return (
    <div className="grid gap-3">
      <Reorder.Group
        axis="y"
        values={value.map((c) => c.key)}
        onReorder={(keys: string[]) => onChange(keys.map((key) => value.find((c) => c.key === key)!))}
        className="divide-y rounded-xl border"
      >
        {value.map((c) => (
          <Line
            key={c.key}
            column={c}
            label={label.get(c.key) ?? c.key}
            onMove={(by) => move(c.key, by)}
            onRename={(heading) => onChange(value.map((v) => (v.key === c.key ? { ...v, heading } : v)))}
            onRemove={() => onChange(value.filter((v) => v.key !== c.key))}
          />
        ))}
      </Reorder.Group>
      {free.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Add a column">
          {free.map(({ key, heading, label }) => (
            <Button
              key={key}
              type="button"
              variant="outline"
              size="sm"
              className="h-9 rounded-full md:h-8"
              onClick={() => onChange([...value, { key, heading }])}
            >
              <PlusIcon aria-hidden /> <span className="sr-only">Add </span>
              {label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function Line({
  column,
  label,
  onMove,
  onRename,
  onRemove,
}: {
  column: ExportColumn;
  label: string;
  onMove: (by: number) => void;
  onRename: (heading: string) => void;
  onRemove: () => void;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={column.key}
      dragListener={false}
      dragControls={controls}
      transition={tween("move")}
      className="bg-card flex items-center gap-2 p-2 first:rounded-t-xl last:rounded-b-xl"
    >
      <button
        type="button"
        aria-label={`Move ${label} with the up and down arrows`}
        onPointerDown={(e) => controls.start(e)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          onMove(e.key === "ArrowUp" ? -1 : 1);
        }}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 grid h-9 w-7 shrink-0 cursor-grab touch-none place-items-center rounded-md outline-none focus-visible:ring-[3px] active:cursor-grabbing"
      >
        <GripVerticalIcon className="size-4" strokeWidth={1.5} aria-hidden />
      </button>
      <span className="w-28 shrink-0 truncate text-sm">{label}</span>
      <Input
        value={column.heading}
        maxLength={60}
        onChange={(e) => onRename(e.target.value)}
        aria-label={`Heading for ${label}`}
        className="h-9 min-w-0 flex-1 text-base md:text-sm"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`Take out ${label}`}
        onClick={onRemove}
        className="size-9 shrink-0"
      >
        <XIcon aria-hidden />
      </Button>
    </Reorder.Item>
  );
}
