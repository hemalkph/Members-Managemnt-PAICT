// Starts the roster worker. Kept apart from roster.ts so the worker does not import the file that starts it.
import { parseRosterBuffer, ROSTER_MAX_BYTES, type ImportPreview, type RosterOptions } from "@/lib/post/roster";

const WORKER_FROM_BYTES = 512 * 1024;

/** Read a Speed Post list file. Large files are parsed off the main thread. */
export async function readRoster(file: File, opts: RosterOptions = {}): Promise<ImportPreview> {
  if (!/\.(csv|xlsx)$/i.test(file.name)) throw new Error("Choose an Excel (.xlsx) or CSV (.csv) file.");
  if (file.size > ROSTER_MAX_BYTES) throw new Error("The file is larger than 10 MB.");
  const buffer = await file.arrayBuffer();
  if (typeof Worker === "undefined" || file.size < WORKER_FROM_BYTES) return parseRosterBuffer(file.name, buffer, opts);

  const worker = new Worker(new URL("./roster.worker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise<ImportPreview>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<{ ok: true; preview: ImportPreview } | { ok: false; error: string }>) =>
        e.data.ok ? resolve(e.data.preview) : reject(new Error(e.data.error));
      worker.onerror = () => reject(new Error("Could not read this file."));
      worker.postMessage({ fileName: file.name, buffer, opts }, [buffer]);
    });
  } finally {
    worker.terminate();
  }
}
