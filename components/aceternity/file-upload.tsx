"use client";

// Based on Aceternity UI's File Upload (https://ui.aceternity.com/components/file-upload): a drop zone
// that shows the chosen file as a card. Its grid pattern and shine are removed, and react-dropzone is
// replaced by the browser's own drag events and a hidden file input.

import { useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { FileSpreadsheetIcon, UploadIcon } from "lucide-react";
import { formatBytes } from "@/lib/core/format";
import { tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Whether a file matches an accept list like ".csv,.xlsx". */
export function acceptsFile(name: string, accept: string): boolean {
  const lower = name.toLowerCase();
  return accept
    .split(",")
    .map((a) => a.trim().toLowerCase())
    .some((ext) => ext && lower.endsWith(ext));
}

export function FileUpload({
  accept,
  onFile,
  file,
  disabled = false,
  label = "Drop the file here, or choose one",
  hint,
  className,
}: {
  accept: string;
  onFile: (file: File) => void;
  /** The file chosen so far, shown as a card. */
  file?: { name: string; size: number } | null;
  disabled?: boolean;
  label?: string;
  hint?: string;
  className?: string;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [wrongType, setWrongType] = useState(false);

  const take = (f: File | undefined) => {
    if (!f) return;
    if (!acceptsFile(f.name, accept)) {
      setWrongType(true);
      return;
    }
    setWrongType(false);
    onFile(f);
  };

  return (
    <div className={cn("grid gap-2", className)}>
      <label
        htmlFor={id}
        onDragOver={(e) => {
          if (disabled) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!disabled) take(e.dataTransfer.files[0]);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center text-sm transition-colors duration-200 ease-(--ease-desk)",
          over ? "border-primary bg-primary/5" : "hover:bg-muted/40",
          disabled && "pointer-events-none opacity-60",
        )}
      >
        <UploadIcon className={cn("size-5", over ? "text-primary" : "text-muted-foreground")} aria-hidden />
        <span className="font-medium">{label}</span>
        {hint && <span className="text-muted-foreground">{hint}</span>}
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {wrongType && (
        <p className="text-destructive text-sm" role="alert">
          Choose a {accept.replaceAll(",", " or ")} file
        </p>
      )}
      <AnimatePresence initial={false}>
        {file && (
          <motion.div
            key={file.name}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={tween("move")}
            className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm"
          >
            <FileSpreadsheetIcon className="text-muted-foreground size-4 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{file.name}</span>
            <span className="text-muted-foreground font-mono text-xs tabular-nums">{formatBytes(file.size)}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
