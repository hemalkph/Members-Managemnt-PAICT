"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { payoutBankTextAction } from "@/lib/actions/payments";

/**
 * Fetch the bank details text for these payouts and put it on the clipboard, then say so.
 * Safari only lets a click write to the clipboard if the write starts during the click, so
 * the write starts at once and waits for the text from the server. Returns true when copied.
 */
export async function copyBankDetails(ids: string[], what: string): Promise<boolean> {
  let failure: string | null = null;
  let missing: string[] = [];
  const load = async () => {
    let result;
    try {
      result = await payoutBankTextAction({ ids });
    } catch {
      result = { ok: false as const, error: "Could not load the bank details. Check the connection and try again." };
    }
    if (!result.ok || !result.data) {
      failure = result.ok ? "Could not load the bank details." : result.error;
      throw new Error(failure);
    }
    missing = result.data.missing;
    return result.data.text;
  };

  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      const blob = load().then((text) => new Blob([text], { type: "text/plain" }));
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
    } else {
      await navigator.clipboard.writeText(await load());
    }
  } catch {
    toast.error(failure ?? "Could not copy to the clipboard");
    return false;
  }
  toast.success(`Copied ${what}`, {
    description: missing.length
      ? `Paste it in WhatsApp. Not included, no bank details yet: ${missing.join(", ")}`
      : "Paste it in WhatsApp",
  });
  return true;
}

/** Small copy button for one member's bank details; shows a tick for a moment after copying. */
export function CopyBankButton({ id, name }: { id: string; name: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const first = name.trim().split(/\s+/)[0];
  const label = `Copy ${first}'s bank details for WhatsApp`;

  const copy = async () => {
    setState("busy");
    const ok = await copyBankDetails([id], `${first}'s bank details`);
    setState(ok ? "done" : "idle");
    if (ok) setTimeout(() => setState("idle"), 2000);
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="icon-sm"
          variant="ghost"
          className="text-muted-foreground -mt-1 rounded-full"
          aria-label={label}
          disabled={state === "busy"}
          onClick={copy}
        >
          {state === "done" ? <CheckIcon className="text-success size-4" /> : <CopyIcon className="size-4" />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
