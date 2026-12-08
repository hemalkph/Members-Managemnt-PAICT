"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useAnimate, useReducedMotion } from "motion/react";
import { CheckIcon, CornerDownLeftIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { parseCount } from "@/lib/class-desk/count";
import { DURATION } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * The one way to type a count on the class desk pages. Enter saves and moves on to the next one.
 * The save runs in a transition, so the caller can show the new number at once (useOptimistic)
 * and it falls back by itself if the server refuses; the field then shakes once.
 */
export function CountEntry({
  id,
  label,
  initial,
  quick,
  check,
  onSave,
  onNext,
  onCancel,
  disabled = false,
  autoFocus = false,
  max = 100_000,
  hideLabel = false,
  className,
}: {
  id: string;
  label: string;
  /** The count saved now, shown as the placeholder (null before the first). */
  initial: number | null;
  /** Amounts that fill the field with one tap. */
  quick?: number[];
  /** A warning for an unusual number; the first Enter shows it, the second saves. */
  check?: (n: number) => string | null;
  /** Save the count; resolve true when it was saved. */
  onSave: (n: number) => Promise<boolean>;
  onNext?: () => void;
  onCancel?: () => void;
  disabled?: boolean;
  autoFocus?: boolean;
  max?: number;
  hideLabel?: boolean;
  className?: string;
}) {
  const [text, setText] = useState("");
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reduce = useReducedMotion();
  const inputRef = useRef<HTMLInputElement>(null);

  // The check shows for a second after a save.
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 1000);
    return () => clearTimeout(t);
  }, [saved]);

  const shake = () => {
    if (reduce || !scope.current) return;
    void animate(scope.current, { x: [0, -4, 4, 0] }, { duration: DURATION.quick * 2 });
  };

  const submit = () => {
    if (pending || disabled) return;
    const n = parseCount(text, max);
    if (n === null) {
      setError(`Type a whole number from 0 to ${max.toLocaleString("en-GB")}`);
      shake();
      return;
    }
    const message = check?.(n) ?? null;
    if (message && message !== warning) {
      setWarning(message);
      return;
    }
    setError(null);
    setWarning(null);
    startTransition(async () => {
      const ok = await onSave(n);
      if (ok) {
        setText("");
        setSaved(true);
        onNext?.();
      } else {
        shake();
        inputRef.current?.focus();
      }
    });
  };

  return (
    <Field className={cn("gap-2", className)} data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id} className={cn(hideLabel && "sr-only")}>
        {label}
      </FieldLabel>
      <div ref={scope}>
        <InputGroup>
          <InputGroupInput
            ref={inputRef}
            id={id}
            inputMode="numeric"
            autoComplete="off"
            autoFocus={autoFocus}
            disabled={disabled}
            value={text}
            placeholder={initial === null ? "Count" : String(initial)}
            aria-invalid={error ? true : undefined}
            className="font-mono tabular-nums"
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
              setWarning(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              } else if (e.key === "Escape" && onCancel) {
                e.preventDefault();
                onCancel();
              }
            }}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              aria-label={pending ? "Saving" : saved ? "Saved" : "Save"}
              disabled={disabled || pending}
              onClick={submit}
            >
              {pending ? (
                <Loader2Icon className="animate-spin" />
              ) : saved ? (
                <CheckIcon className="text-success" />
              ) : (
                <CornerDownLeftIcon />
              )}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </div>
      {quick && quick.length > 0 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick amounts">
          {quick.map((q) => (
            <Button
              key={q}
              type="button"
              variant="outline"
              size="sm"
              className="h-8 flex-1 font-mono tabular-nums"
              disabled={disabled || pending}
              onClick={() => {
                setText(String(q));
                setError(null);
                setWarning(null);
                inputRef.current?.focus();
              }}
            >
              {q}
            </Button>
          ))}
        </div>
      )}
      {(error || warning) && (
        <FieldDescription className={cn(error ? "text-destructive" : "dark:text-warning text-amber-700")} role="status">
          {error ?? `${warning}. Press Enter again to save`}
        </FieldDescription>
      )}
    </Field>
  );
}
