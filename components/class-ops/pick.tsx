"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const NONE = "__none";

/** A Select over {id, name} rows, with an optional "none" choice. */
export function PickOne({
  options,
  value,
  onChange,
  none,
  label,
  className,
  disabled,
}: {
  options: { id: string; name: string }[];
  value: string | null;
  onChange: (id: string | null) => void;
  /** Text for the empty choice. Leave out to require a pick. */
  none?: string;
  label: string;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <Select
      value={value ?? (none ? NONE : undefined)}
      onValueChange={(v) => onChange(v === NONE ? null : v)}
      disabled={disabled}
    >
      <SelectTrigger aria-label={label} className={className ?? "w-full"}>
        <SelectValue placeholder={`Choose ${label.toLowerCase()}`} />
      </SelectTrigger>
      <SelectContent>
        {none && <SelectItem value={NONE}>{none}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
