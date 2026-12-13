"use client";

import { useState } from "react";
import { StatefulButton } from "@/components/aceternity/stateful-button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { setAnswerSheetAction } from "@/lib/actions/online-answers";

/** For an Operator: the Google sheet behind this paper's online Form. */
export function AnswerSheetForm({ paperId, url }: { paperId: string; url: string | null }) {
  const [value, setValue] = useState(url ?? "");
  const [kept, setKept] = useState(url ?? "");
  const [error, setError] = useState<string | null>(null);
  const changed = value.trim() !== kept;

  const save = async () => {
    setError(null);
    const res = await setAnswerSheetAction({ paperId, url: value }).catch(() => ({
      ok: false as const,
      error: "There is no connection. Try again.",
    }));
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    setKept(value.trim());
    return true;
  };

  return (
    <Field>
      <FieldLabel htmlFor={`sheet-${paperId}`}>Online answers sheet</FieldLabel>
      <div className="flex gap-2">
        <Input
          id={`sheet-${paperId}`}
          inputMode="url"
          placeholder="Google sheet link"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-11 text-base md:h-9 md:text-sm"
        />
        {changed && (
          <StatefulButton variant="outline" onClick={save} doneLabel="Kept">
            {value.trim() ? "Keep link" : "Remove link"}
          </StatefulButton>
        )}
      </div>
      <FieldDescription>
        {error ? (
          <span className="text-destructive">{error}</span>
        ) : (
          "Students who wrote online are added to the Online hall from this sheet."
        )}
      </FieldDescription>
    </Field>
  );
}
