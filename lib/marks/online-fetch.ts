import "server-only";

import { sheetExportUrl } from "@/lib/marks/online-sheet";
import { accessToken } from "@/lib/work/drive";

/*
 * Reads online answers from Google with the app's own Google account, so the
 * sheet and the Form's upload folder can stay private. A sheet that is open to
 * anyone with the link still works without it.
 */

export class OnlineError extends Error {}

const MAX_SHEET = 5 * 1024 * 1024;
const MAX_FILE = 30 * 1024 * 1024;
const SHOWN = /^(application\/pdf|image\/(png|jpeg|webp|gif|heic|heif))$/;

async function token(): Promise<string | null> {
  try {
    return await accessToken();
  } catch {
    return null;
  }
}

/** The sheet as CSV text. */
export async function readAnswerSheet(url: string): Promise<string> {
  const csvUrl = sheetExportUrl(url);
  if (!csvUrl) throw new OnlineError("This is not a Google Sheets link.");
  const app = await token();
  for (const auth of app ? [app, null] : [null]) {
    const res = await fetch(csvUrl, {
      headers: auth ? { authorization: `Bearer ${auth}` } : {},
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    }).catch(() => null);
    if (!res?.ok || !(res.headers.get("content-type") ?? "").includes("text/csv")) continue;
    if (Number(res.headers.get("content-length") ?? 0) > MAX_SHEET) throw new OnlineError("This sheet is too big to read.");
    const text = await res.text();
    if (text.length > MAX_SHEET) throw new OnlineError("This sheet is too big to read.");
    return text;
  }
  throw new OnlineError("The app can't read this sheet. Share it with the app's Google account, or let anyone with the link view it.");
}

/** An uploaded answer: a PDF or a picture. null when the app can't reach it. */
export async function fetchAnswerFile(id: string): Promise<{ body: ReadableStream<Uint8Array>; type: string; size: number } | null> {
  const app = await token();
  if (!app) return null;
  const headers = { authorization: `Bearer ${app}` };
  const base = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`;
  const meta = await fetch(`${base}?fields=mimeType,size&supportsAllDrives=true`, { headers, cache: "no-store" }).catch(() => null);
  if (!meta?.ok) return null;
  const { mimeType, size } = (await meta.json()) as { mimeType?: string; size?: string };
  if (!mimeType || !SHOWN.test(mimeType) || Number(size ?? 0) > MAX_FILE) return null;
  const res = await fetch(`${base}?alt=media&supportsAllDrives=true`, { headers, cache: "no-store" }).catch(() => null);
  if (!res?.ok || !res.body) return null;
  return { body: res.body, type: mimeType, size: Number(size ?? 0) };
}
