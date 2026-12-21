"use client";

import { useState } from "react";
import { Loader2Icon, SparklesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { suggestAssigneesAction } from "@/lib/actions/suggestions";
import type { Suggestion } from "@/lib/team/suggestions";
import { cn } from "@/lib/utils";

const LEVEL_TEXT = { available: "text-success", away: "text-warning", clash: "text-destructive" } as const;

/** "Suggest" next to a member picker. Loads only when opened, and only proposes. */
export function AssigneeSuggestions({
  from,
  to,
  roleId = null,
  stage = null,
  onPick,
}: {
  /** The window to check. Missing ends mean from now and a week after the start. */
  from: string | null;
  to: string | null;
  roleId?: string | null;
  stage?: string | null;
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ list: Suggestion[] } | { error: string } | null>(null);

  const load = async () => {
    setState(null);
    const start = from ?? new Date().toISOString();
    const end = to ?? new Date(Date.parse(start) + 7 * 86_400_000).toISOString();
    const res = await suggestAssigneesAction({ from: start, to: end, roleId, stage }).catch(() => null);
    setState(
      res?.ok
        ? { list: (res.data?.suggestions ?? []).slice(0, 5) }
        : { error: res ? res.error : "Could not load suggestions" },
    );
  };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) void load();
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs">
          <SparklesIcon /> Suggest
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-2">
        <p className="text-muted-foreground text-xs">By who is free and has the least due. You choose.</p>
        {state === null ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Loader2Icon className="size-4 animate-spin" /> Checking the team
          </p>
        ) : "error" in state ? (
          <p className="text-sm">{state.error}. Pick from the list as usual.</p>
        ) : state.list.length === 0 ? (
          <p className="text-sm">No one with that role is active.</p>
        ) : (
          <ul className="divide-y">
            {state.list.map((s) => (
              <li key={s.id} className="flex items-start gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{s.name}</p>
                  <p className="text-muted-foreground text-xs">
                    <span className={cn(LEVEL_TEXT[s.level])}>{s.reasons[0]}</span>
                    {s.reasons.slice(1).map((r) => ` · ${r}`)}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={s.level === "clash"}
                  onClick={() => {
                    onPick(s.id);
                    setOpen(false);
                  }}
                >
                  Choose
                </Button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
