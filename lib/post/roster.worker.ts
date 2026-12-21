// Parses a large Speed Post list off the main thread (started by readRoster in lib/post/read-roster.ts).
import { parseRosterBuffer, type RosterOptions } from "@/lib/post/roster";

self.onmessage = async (e: MessageEvent<{ fileName: string; buffer: ArrayBuffer; opts: RosterOptions }>) => {
  try {
    self.postMessage({ ok: true, preview: await parseRosterBuffer(e.data.fileName, e.data.buffer, e.data.opts) });
  } catch (err) {
    self.postMessage({ ok: false, error: err instanceof Error ? err.message : "Could not read this file." });
  }
};
