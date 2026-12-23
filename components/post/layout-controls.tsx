"use client";

import { useState, useTransition } from "react";
import { ChevronDownIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { PillSwitcher } from "@/components/rare-ui/pill-switcher";
import { RubberSegment } from "@/components/reactbits/rubber-segment";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { deletePostLabelLayoutAction, savePostLabelLayoutAction } from "@/lib/actions/post";
import type { PostLabelLayout } from "@/lib/post/queries";
import { GRID_PRESETS, LABEL_DESIGNS, LABEL_FIELDS, type LabelDesign, type SheetLayout } from "@/lib/post/sheets";

const FIELD_LABEL: Record<(typeof LABEL_FIELDS)[number], string> = {
  name: "Name",
  address: "Address",
  city: "City",
  ref: "Reference",
  tel: "Phones",
};

/** Design, grid and saved layouts. Receiver and sender sheets use the same controls. */
export function LayoutControls({
  layout,
  onChange,
  error,
  layouts,
  onLayoutsChanged,
  canEdit,
  locked = false,
  sender = false,
  slotForced = false,
}: {
  layout: SheetLayout;
  onChange: (next: SheetLayout) => void;
  error: string | null;
  layouts: PostLabelLayout[];
  onLayoutsChanged: () => void;
  canEdit: boolean;
  locked?: boolean;
  /** A sender label has no reference or parcel code to show. */
  sender?: boolean;
  /** Trays share a sheet, so the code cannot be switched off. */
  slotForced?: boolean;
}) {
  const [saveName, setSaveName] = useState("");
  const [pending, startTransition] = useTransition();
  const gridKey = Object.entries(GRID_PRESETS).find(([, g]) => g.cols === layout.cols && g.rows === layout.rows)?.[0] ?? "custom";

  const saveLayout = () =>
    startTransition(async () => {
      const res = await savePostLabelLayoutAction({ name: saveName, layout });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      setSaveName("");
      onLayoutsChanged();
    });
  const deleteLayout = (id: string) =>
    startTransition(async () => {
      const res = await deletePostLabelLayoutAction({ id });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      onLayoutsChanged();
    });

  return (
    <>
      <fieldset className="space-y-1.5" disabled={locked}>
        <Label>Design</Label>
        <RubberSegment<LabelDesign>
          label="Label design"
          value={layout.design}
          onChange={(design) => !locked && onChange({ ...layout, design })}
          options={[...LABEL_DESIGNS]}
          className="w-full"
        />
      </fieldset>
      {error && <p className="text-destructive text-sm">{error}</p>}
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button variant="outline" size="sm" className="w-full justify-between">
            Layout · {gridKey === "custom" ? `${layout.cols} × ${layout.rows}` : gridKey} {layout.orientation}
            <ChevronDownIcon />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-3 pt-3">
          <fieldset className="space-y-3" disabled={locked}>
            {layouts.length > 0 && (
              <div className="space-y-1.5">
                <Label>Saved layouts</Label>
                <PillSwitcher
                  label="Saved layout"
                  value={layouts.find((l) => JSON.stringify(l.layout) === JSON.stringify(layout))?.id ?? ""}
                  options={[
                    { value: "", label: "Custom / default" },
                    ...layouts.map((l) => ({
                      value: l.id,
                      label: l.name,
                      hint: `${l.layout.cols}×${l.layout.rows}`,
                    })),
                  ]}
                  onChange={(id) => {
                    const found = layouts.find((l) => l.id === id);
                    if (found) onChange(found.layout);
                  }}
                  className="w-full max-w-none justify-between"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Orientation</Label>
              <RubberSegment<SheetLayout["orientation"]>
                label="Page orientation"
                value={layout.orientation}
                onChange={(orientation) => !locked && onChange({ ...layout, orientation })}
                options={[
                  { value: "landscape", label: "Landscape" },
                  { value: "portrait", label: "Portrait" },
                ]}
                className="w-full"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="grid">Grid preset</Label>
                <NativeSelect
                  id="grid"
                  value={gridKey}
                  onChange={(e) => {
                    const g = GRID_PRESETS[e.target.value as keyof typeof GRID_PRESETS];
                    if (g) onChange({ ...layout, ...g });
                  }}
                >
                  {Object.keys(GRID_PRESETS).map((k) => (
                    <NativeSelectOption key={k} value={k}>
                      {k}
                    </NativeSelectOption>
                  ))}
                  <NativeSelectOption value="custom">Custom</NativeSelectOption>
                </NativeSelect>
              </div>
              {(
                [
                  ["cols", "Columns", 1, 8, 1],
                  ["rows", "Rows", 1, 12, 1],
                  ["margin", "Margin mm", 0, 40, 0.5],
                  ["gap", "Gap mm", 0, 20, 0.5],
                  ["fontPt", "Text pt", 8, 14, 0.5],
                ] as const
              ).map(([key, text, min, max, step]) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`layout-${key}`}>{text}</Label>
                  <Input
                    id={`layout-${key}`}
                    type="number"
                    inputMode="decimal"
                    min={min}
                    max={max}
                    step={step}
                    value={layout[key]}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (Number.isFinite(n) && n >= min && n <= max) onChange({ ...layout, [key]: step === 1 ? Math.round(n) : n });
                    }}
                  />
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <label className="flex items-center justify-between gap-2 text-sm">
                Lines between labels
                <Switch checked={layout.cutLines} onCheckedChange={(c) => onChange({ ...layout, cutLines: c })} />
              </label>
              {!sender && (
                <>
              <label className="flex items-center justify-between gap-2 text-sm">
                Tray-Slot code
                <Switch
                  checked={layout.showSlot || slotForced}
                  disabled={slotForced}
                  onCheckedChange={(c) => onChange({ ...layout, showSlot: c })}
                />
              </label>
              {slotForced && (
                <p className="text-muted-foreground text-xs">Always on when trays share a sheet.</p>
              )}
                </>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {LABEL_FIELDS.filter((f) => !sender || f !== "ref").map((f) => (
                <label key={f} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={layout.fields[f]}
                    disabled={f === "name" || f === "address"}
                    onCheckedChange={(c) => onChange({ ...layout, fields: { ...layout.fields, [f]: c === true } })}
                  />
                  {FIELD_LABEL[f]}
                </label>
              ))}
            </div>
          </fieldset>
          {canEdit && !locked && (
            <div className="space-y-2 border-t pt-3">
              <div className="flex gap-1.5">
                <Input
                  value={saveName}
                  maxLength={60}
                  placeholder="Layout name"
                  aria-label="Layout name"
                  onChange={(e) => setSaveName(e.target.value)}
                />
                <Button variant="outline" disabled={pending || !saveName.trim()} onClick={saveLayout}>
                  Save
                </Button>
              </div>
              {layouts.map((l) => (
                <div key={l.id} className="flex items-center justify-between text-sm">
                  {l.name}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Delete layout ${l.name}`}
                    disabled={pending}
                    onClick={() => deleteLayout(l.id)}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CollapsibleContent>
      </Collapsible>
    </>
  );
}
