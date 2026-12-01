"use client";

import { useCallback, useEffect, useState } from "react";
import { DownloadIcon, Loader2Icon, RotateCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { receiptFileName } from "./receipt-file-name";
import { downloadFile, saveMethod } from "./save-receipt";

type State = { kind: "loading" } | { kind: "ready"; file: File } | { kind: "failed" };

/**
 * Saves the receipt as a PNG: the share sheet on phones (Save Image, WhatsApp…), a
 * download elsewhere. The image is fetched when the button appears, because iPhone
 * Safari refuses to share after a network request inside the tap.
 */
export function SaveReceiptButton({ token, payslipNo }: { token: string; payslipNo: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    fetch(`/receipt/${token}/image`, { cache: "no-store" })
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(String(res.status)))))
      .then((blob) => live && setState({ kind: "ready", file: new File([blob], receiptFileName(payslipNo), { type: "image/png" }) }))
      .catch(() => live && setState({ kind: "failed" }));
    return () => {
      live = false;
    };
  }, [token, payslipNo, attempt]);

  const save = useCallback(async (file: File) => {
    const method = saveMethod({
      canShareFiles: Boolean(navigator.canShare?.({ files: [file] })),
      touch: window.matchMedia("(pointer: coarse)").matches,
    });
    if (method === "share") {
      try {
        await navigator.share({ files: [file], title: "Salary receipt" });
        return;
      } catch (error) {
        if ((error as Error).name === "AbortError") return; // they closed the share sheet
        // NotAllowedError and friends: fall back to a download.
      }
    }
    downloadFile(file);
  }, []);

  if (state.kind === "failed") {
    return (
      <div className="flex flex-col items-center gap-2 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-300" role="alert">
          Couldn&apos;t prepare your receipt
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setState({ kind: "loading" });
            setAttempt((n) => n + 1);
          }}
        >
          <RotateCwIcon /> Retry
        </Button>
      </div>
    );
  }

  return (
    <Button
      size="lg"
      className="rounded-full"
      disabled={state.kind === "loading"}
      onClick={() => state.kind === "ready" && save(state.file)}
    >
      {state.kind === "loading" ? <Loader2Icon className="animate-spin" /> : <DownloadIcon />}
      Save receipt
    </Button>
  );
}
