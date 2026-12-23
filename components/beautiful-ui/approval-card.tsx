"use client";

// Beautiful UI, Approval Card (https://www.beautifului.dev).
// Copyright (c) 2026 Shane Levine, MIT.
// Changed: one question with real radio buttons, the options side by side, and nothing is sent on its own.

import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ApprovalCard<T extends string>({
  question,
  options,
  value,
  onChange,
  footer,
}: {
  question: string;
  options: { value: T; label: string; body: ReactNode }[];
  /** Null until someone chooses. */
  value: T | null;
  onChange: (value: T) => void;
  footer: ReactNode;
}) {
  const name = useId();
  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-3 text-sm font-medium">{question}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {options.map((o) => (
            <label
              key={o.value}
              className={cn(
                "has-focus-visible:ring-ring/50 bg-card cursor-pointer space-y-3 rounded-xl border p-4 text-sm transition-colors has-focus-visible:ring-[3px]",
                o.value === value ? "border-primary bg-primary/5" : "hover:bg-muted/40",
              )}
            >
              <span className="flex items-center gap-2">
                <input
                  type="radio"
                  name={name}
                  checked={o.value === value}
                  onChange={() => onChange(o.value)}
                  className="accent-primary size-4 outline-none"
                />
                <span className={cn(o.value === value ? "text-foreground" : "text-muted-foreground")}>{o.label}</span>
              </span>
              {o.body}
            </label>
          ))}
        </div>
      </fieldset>
      {footer}
    </div>
  );
}
