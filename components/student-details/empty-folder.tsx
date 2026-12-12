"use client";

import { useRef, useState } from "react";
import { FolderPlusIcon, UploadIcon } from "lucide-react";
import { acceptsFile } from "@/components/aceternity/file-upload";
import { EmptyState } from "@/components/empty-state";
import { Folder } from "@/components/rare-ui/folder-component";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const DETAILS_FILES = ".xlsx,.csv";

/** The page before the first upload. The folder opens while a file is dragged over it. */
export function EmptyFolder({ onFile, onUpload }: { onFile: (file: File) => void; onUpload: () => void }) {
  const [over, setOver] = useState(false);
  const [hover, setHover] = useState(false);
  const [wrongType, setWrongType] = useState(false);
  // Moving onto a child also fires dragleave on the parent, so count them.
  const depth = useRef(0);
  const settle = (next: number) => {
    depth.current = Math.max(0, next);
    setOver(depth.current > 0);
  };
  return (
    <div
      onDragEnter={(e) => {
        e.preventDefault();
        settle(depth.current + 1);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => settle(depth.current - 1)}
      onDrop={(e) => {
        e.preventDefault();
        settle(0);
        const file = e.dataTransfer.files[0];
        if (!file) return;
        setWrongType(!acceptsFile(file.name, DETAILS_FILES));
        if (acceptsFile(file.name, DETAILS_FILES)) onFile(file);
      }}
    >
      <EmptyState
        icon={FolderPlusIcon}
        art={
          // The same as the button below, so the keyboard and screen readers only meet one.
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={onUpload}
            onPointerEnter={(e) => setHover(e.pointerType === "mouse")}
            onPointerLeave={() => setHover(false)}
            className="cursor-pointer"
          >
            <Folder open={over || hover} />
          </button>
        }
        title={over ? "Drop the file to check it" : "No students yet"}
        description={
          wrongType
            ? "Choose an Excel (.xlsx) or CSV file"
            : "Drop the student details file from the LMS here. You see every change before it is saved."
        }
        action={
          <Button onClick={onUpload}>
            <UploadIcon /> Upload details
          </Button>
        }
        className={cn("pt-20 transition-colors", over && "border-primary bg-primary/5")}
      />
    </div>
  );
}
