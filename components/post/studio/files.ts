"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { listExcel } from "@/lib/post/label-excel";
import { classNameOf, listCsv, type LabelDoc } from "@/lib/post/label-set";
import { readRoster } from "@/lib/post/read-roster";
import type { PostalRow } from "@/lib/post/roster";

export type ReadList = { to: { name: string; special: boolean }; rows: PostalRow[] };

/** Read lists one after another. A file that can't be read says why and the others still go in. */
export async function readLists(files: File[]): Promise<{ lists: ReadList[]; bad: string[] }> {
  const lists: ReadList[] = [];
  const bad: string[] = [];
  for (const file of files) {
    try {
      const { rows } = await readRoster(file);
      lists.push({ to: classNameOf(file.name, rows), rows });
    } catch (err) {
      bad.push(`${file.name}: ${err instanceof Error ? err.message : "This file could not be read."}`);
    }
  }
  return { lists, bad };
}

/** Files can be dropped anywhere on the page. True while they are held over it. */
export function useFileDrop(onFiles: (files: File[]) => void): boolean {
  const [over, setOver] = useState(false);
  const on = useEffectEvent((e: DragEvent) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    if (e.type === "drop") {
      setOver(false);
      const files = [...e.dataTransfer.files];
      if (files.length) onFiles(files);
    } else setOver(e.type !== "dragleave" || e.relatedTarget !== null);
  });
  useEffect(() => {
    const listen = (e: DragEvent) => on(e);
    const kinds = ["dragenter", "dragover", "dragleave", "drop"] as const;
    kinds.forEach((k) => window.addEventListener(k, listen));
    return () => kinds.forEach((k) => window.removeEventListener(k, listen));
  }, []);
  return over;
}

const MIME = { xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", csv: "text/csv;charset=utf-8", pdf: "application/pdf" };

export function saveFile(name: string, kind: keyof typeof MIME, file: BlobPart) {
  const url = URL.createObjectURL(new Blob([file], { type: MIME[kind] }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/\s*[\\/:*?"<>|]+\s*/g, " ").trim()}.${kind}`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Download the list of a set, or of one class in it. */
export async function saveList(name: string, doc: LabelDoc, kind: "xlsx" | "csv", tray?: number) {
  saveFile(name, kind, kind === "csv" ? listCsv(doc, tray) : await listExcel(doc, tray));
}
