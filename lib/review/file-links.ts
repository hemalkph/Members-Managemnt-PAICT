import { useEffect, useState } from "react";
import type { PreviewKind } from "./preview";

export type FileLink = { id: string; url: string; kind: PreviewKind };
type Entry = { files: FileLink[]; expiresAt: number };

/** A cached answer is reused while at least 10 seconds of its signed links remain. */
export function fresh(entry: { expiresAt: number } | undefined, now: number): boolean {
  return !!entry && entry.expiresAt - now >= 10_000;
}

/** Images show by themselves; a PDF downloads the whole file, so it waits for a click. */
export function autoLoads(kind: PreviewKind): boolean {
  return kind === "image";
}

const cache = new Map<string, Entry>();

/**
 * Preview links for the item the reviewer has stopped on. Nothing is fetched until the
 * id has stayed the same for `dwellMs`, so stepping quickly through the list costs nothing.
 */
export function useFileLinks(submissionId: string | null, dwellMs = 250): { files: FileLink[]; loading: boolean } {
  const [state, setState] = useState<{ id: string | null; files: FileLink[] }>({ id: null, files: [] });

  useEffect(() => {
    if (!submissionId) return;
    const hit = cache.get(submissionId);
    if (fresh(hit, Date.now())) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- served from the cache, no request
      setState({ id: submissionId, files: hit!.files });
      return;
    }
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/files/links/${submissionId}`, { signal: abort.signal });
        if (!res.ok) return setState({ id: submissionId, files: [] });
        const entry = (await res.json()) as Entry;
        cache.set(submissionId, entry);
        setState({ id: submissionId, files: entry.files });
      } catch {
        // Aborted (the reviewer moved on) or offline: the file rows still offer Open and Download.
      }
    }, dwellMs);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [submissionId, dwellMs]);

  const ready = state.id === submissionId;
  return { files: ready ? state.files : [], loading: !!submissionId && !ready };
}
