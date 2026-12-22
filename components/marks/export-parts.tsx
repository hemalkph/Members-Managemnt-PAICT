"use client";

import type { ReactNode } from "react";
import { PillSwitcher } from "@/components/rare-ui/pill-switcher";

// The parts of an export window, shared by the Marks desk and A/L Results.

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-3">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Pick<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <PillSwitcher
      label={label}
      options={options}
      value={value}
      onChange={(v) => onChange(v as T)}
      className="h-11 md:h-9"
    />
  );
}

/** Nothing ticked means all of them. */
export function Ticks({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <div className="flex items-baseline gap-2 text-sm" role="group" aria-label={label}>
      <span className="w-14 shrink-0">{label}</span>
      <div className="flex min-w-0 flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((v) => v !== o.value) : [...value, o.value])}
              className="hover:bg-accent aria-pressed:border-primary aria-pressed:bg-primary/10 focus-visible:ring-ring/50 h-10 min-w-10 rounded-full border px-3 transition-colors outline-none focus-visible:ring-[3px] md:h-8 md:min-w-8"
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
