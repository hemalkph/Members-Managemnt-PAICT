"use client";

import { useState, useTransition, type ReactNode } from "react";
import { MinusIcon, PlusIcon, XIcon } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { MiniSheet, Sticker } from "@/components/post/label-stage";
import type { StudioLabel } from "@/components/post/label-sheet";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { deletePostLabelLayoutAction, savePostLabelLayoutAction } from "@/lib/actions/post";
import type { ActionResult } from "@/lib/core/action-result";
import type { PostLabelLayout } from "@/lib/post/queries";
import {
  geometry,
  GRID_PRESETS,
  LABEL_DESIGNS,
  MODE_LABEL,
  type LabelDesign,
  type PrintMode,
  type PrintOptions,
  type SheetCell,
  type SheetLayout,
} from "@/lib/post/sheets";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const mm = (n: number) => String(Math.round(n * 10) / 10);

/** Pick a design from the real label, drawn small in each one. */
export function DesignPicker({ layout, label, tight, pt, onChange }: { layout: SheetLayout; label: StudioLabel; tight?: boolean; pt?: number; onChange: (design: LabelDesign) => void }) {
  return (
    <fieldset className="ls-designs">
      <legend>How they look</legend>
      {LABEL_DESIGNS.map((d) => (
        <label key={d.value}>
          <input type="radio" name="label-design" className="sr-only" checked={layout.design === d.value} onChange={() => onChange(d.value)} />
          <span className="ls-lift" aria-hidden>
            <Sticker label={label} layout={{ ...layout, design: d.value }} pt={pt} tight={tight} width={98} height={78} />
          </span>
          <span className="ls-name">
            {layout.design === d.value && <motion.span layoutId="ls-design" className="ps-mark" transition={{ type: "spring", stiffness: 380, damping: 34 }} />}
            {d.label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function Stepper({ label, value, unit = "", min, max, step = 1, onChange }: { label: string; value: number; unit?: string; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  return (
    <div className="ls-pair" role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" className="ps-step" aria-label={`${label}, less`} disabled={value - step < min} onClick={() => onChange(value - step)}>
        <MinusIcon className="size-4" />
      </button>
      <output className="ps-n">
        {value}
        {unit}
      </output>
      <button type="button" className="ps-step" aria-label={`${label}, more`} disabled={value + step > max} onClick={() => onChange(value + step)}>
        <PlusIcon className="size-4" />
      </button>
    </div>
  );
}

function Toggle({ children, ...props }: { children: ReactNode; checked: boolean; disabled?: boolean; onCheckedChange: (on: boolean) => void }) {
  return (
    <label className="ls-pair">
      <span>{children}</span>
      <Switch {...props} />
    </label>
  );
}

export type PrintOrder = { options: PrintOptions; onChange: (next: PrintOptions) => void; counts: Record<PrintMode, number> };

/** The paper, the order and saved layouts. Receiver and sender sheets share it; every change shows on the sheet at once. */
export function PaperPanel({
  layout,
  onChange,
  error,
  layouts,
  onLayoutsChanged,
  canEdit,
  order,
  empty,
  onTest,
}: {
  layout: SheetLayout;
  onChange: (next: SheetLayout) => void;
  error: string | null;
  layouts: PostLabelLayout[];
  onLayoutsChanged: () => void;
  canEdit: boolean;
  /** Receiver labels only: which pile goes on which sheet. */
  order?: PrintOrder;
  /** Spaces left without a label. */
  empty?: number;
  onTest: () => void;
}) {
  const [saveName, setSaveName] = useState("");
  const [pending, startTransition] = useTransition();
  const per = layout.cols * layout.rows;
  const g = geometry(layout);
  const preset = Object.entries(GRID_PRESETS).find(([, p]) => p.cols === layout.cols && p.rows === layout.rows)?.[0];
  const blank = (n: number): SheetCell[] => Array.from({ length: n }, (_, i) => ({ type: "label", parcelId: String(i), tray: "", code: "", rev: 1 }));

  const run = (fn: () => Promise<ActionResult<unknown>>, after?: () => void) =>
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      after?.();
      onLayoutsChanged();
    });

  return (
    <div className="ls-paper">
      {order && (
        <>
          <fieldset>
            <legend>Which labels share a sheet?</legend>
            {(Object.keys(MODE_LABEL) as PrintMode[]).map((m) => (
              <label key={m} className="ls-pair">
                <input type="radio" name="print-order" checked={order.options.mode === m} onChange={() => order.onChange({ ...order.options, mode: m })} />
                <span>{MODE_LABEL[m]}</span>
                <span className="ps-q ps-n">{plural(order.counts[m], "sheet")}</span>
              </label>
            ))}
            {order.options.mode !== "separate" && (
              <Toggle checked={order.options.dividers} onCheckedChange={(dividers) => order.onChange({ ...order.options, dividers })}>
                Leave a marked space between piles
              </Toggle>
            )}
            <Toggle checked={order.options.reverse} onCheckedChange={(reverse) => order.onChange({ ...order.options, reverse })}>
              Print the last sheet first
            </Toggle>
          </fieldset>

          <fieldset>
            <legend>Is the first sheet partly used?</legend>
            <p className="ps-q">
              {order.options.firstSlot === 1 ? "Tap the first empty space and printing starts there." : `Printing starts at space ${order.options.firstSlot}. Tap the first one for a full sheet.`}
            </p>
            <div className="ls-used" data-tall={layout.orientation === "portrait" || undefined} style={{ gridTemplate: `repeat(${layout.rows}, 1fr) / repeat(${layout.cols}, 1fr)` }}>
              {Array.from({ length: per }, (_, i) => (
                <label key={i} data-used={i + 1 < order.options.firstSlot || undefined}>
                  <input
                    type="radio"
                    name="first-space"
                    className="sr-only"
                    aria-label={`Start at space ${i + 1}`}
                    checked={order.options.firstSlot === i + 1}
                    onChange={() => order.onChange({ ...order.options, firstSlot: i + 1 })}
                  />
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}

      <fieldset>
        <legend>Labels on a sheet</legend>
        <div className="ls-grids">
          {Object.entries(GRID_PRESETS).map(([key, p]) => (
            <label key={key}>
              <input type="radio" name="label-grid" className="sr-only" checked={preset === key} onChange={() => onChange({ ...layout, ...p })} />
              <span className="ls-lift" aria-hidden>
                <MiniSheet cells={blank(p.cols * p.rows)} layout={{ ...p, orientation: layout.orientation }} />
              </span>
              <span className="ls-name">
                {preset === key && <motion.span layoutId="ls-grid" className="ps-mark" transition={{ type: "spring", stiffness: 380, damping: 34 }} />}
                {key}
              </span>
            </label>
          ))}
        </div>
        <RubberSegment<SheetLayout["orientation"]>
          label="Paper direction"
          value={layout.orientation}
          onChange={(orientation) => onChange({ ...layout, orientation })}
          options={[
            { value: "landscape", label: "Landscape" },
            { value: "portrait", label: "Portrait" },
          ]}
          className="w-full"
        />
        <p className="ps-q ps-n">
          Each label is {mm(g.cellW)} by {mm(g.cellH)} mm.{empty ? ` ${plural(empty, "space")} stay${empty === 1 ? "s" : ""} empty.` : ""}
        </p>
        {error && (
          <p className="ps-bad" role="alert">
            {error}
          </p>
        )}
        <details open={!preset || undefined}>
          <summary className="ps-link">Exact sizes</summary>
          <Stepper label="Across" value={layout.cols} min={1} max={8} onChange={(cols) => onChange({ ...layout, cols })} />
          <Stepper label="Down" value={layout.rows} min={1} max={12} onChange={(rows) => onChange({ ...layout, rows })} />
          {(
            [
              ["margin", "Paper edge", 40],
              ["gap", "Space between labels", 20],
            ] as const
          ).map(([key, text, max]) => (
            <label key={key} className="ls-pair">
              <span>{text}, mm</span>
              <input
                type="number"
                inputMode="decimal"
                className="ps-field ps-n"
                min={0}
                max={max}
                step={0.5}
                value={layout[key]}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n) && n >= 0 && n <= max) onChange({ ...layout, [key]: n });
                }}
              />
            </label>
          ))}
        </details>
      </fieldset>

      <fieldset>
        <legend>On each label</legend>
        <Stepper label="Text size" value={layout.fontPt} unit=" pt" min={8} max={14} step={0.5} onChange={(fontPt) => onChange({ ...layout, fontPt })} />
        <div className="ls-ticks">
          {(
            [
              ["city", "City"],
              ["tel", "Phones"],
              ["ref", "Reference"],
            ] as const
          )
            .filter(([f]) => order || f !== "ref")
            .map(([f, text]) => (
              <label key={f}>
                <Checkbox checked={layout.fields[f]} onCheckedChange={(c) => onChange({ ...layout, fields: { ...layout.fields, [f]: c === true } })} />
                {text}
              </label>
            ))}
          {order && (
            <label>
              <Checkbox
                checked={layout.showSlot || order.options.mode !== "separate"}
                disabled={order.options.mode !== "separate"}
                onCheckedChange={(c) => onChange({ ...layout, showSlot: c === true })}
              />
              Parcel code
            </label>
          )}
          <label>
            <Checkbox checked={layout.cutLines} onCheckedChange={(c) => onChange({ ...layout, cutLines: c === true })} />
            Lines to cut along
          </label>
        </div>
        {order && order.options.mode !== "separate" && <p className="ps-q">The parcel code stays on while piles share a sheet.</p>}
      </fieldset>

      {(layouts.length > 0 || canEdit) && (
        <fieldset>
          <legend>Saved layouts</legend>
          {layouts.length > 0 && (
            <div className="ls-saved">
              {layouts.map((l) => (
                <span key={l.id} data-on={JSON.stringify(l.layout) === JSON.stringify(layout) || undefined}>
                  <button type="button" onClick={() => onChange(l.layout)}>
                    {l.name}
                  </button>
                  {canEdit && (
                    <button type="button" aria-label={`Delete the layout ${l.name}`} disabled={pending} onClick={() => run(() => deletePostLabelLayoutAction({ id: l.id }))}>
                      <XIcon className="size-3.5" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
          {canEdit && (
            <form
              className="ps-number"
              onSubmit={(e) => {
                e.preventDefault();
                if (saveName.trim()) run(() => savePostLabelLayoutAction({ name: saveName, layout }), () => setSaveName(""));
              }}
            >
              <input className="ps-field" value={saveName} maxLength={60} placeholder="Name this layout" aria-label="Name this layout" onChange={(e) => setSaveName(e.target.value)} />
              <button type="submit" className="ps-ghost" disabled={pending || !saveName.trim()}>
                Save
              </button>
            </form>
          )}
        </fieldset>
      )}

      <p>
        <button type="button" className="ps-link" onClick={onTest}>
          Print a test sheet
        </button>{" "}
        <span className="ps-q">with made-up names, to check the size on your printer.</span>
      </p>
    </div>
  );
}
