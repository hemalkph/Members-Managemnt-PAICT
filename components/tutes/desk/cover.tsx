"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Booklet } from "@/components/paper/kit";
import { validateCoverFile } from "@/lib/tutes/cover-image";

const TYPES = "image/jpeg,image/png,image/webp";

/** The cover of a tute, with a photo from the device or straight from the camera. */
export function CoverPhoto({ code, name, cover, busy, onFile, onRemove }: { code: string; name: string; cover?: string; busy?: boolean; onFile: (file: File) => void; onRemove?: () => void }) {
  const pick = useRef<HTMLInputElement>(null);
  const shoot = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const take = (file: File | undefined) => {
    if (!file) return;
    const wrong = validateCoverFile(file);
    if (wrong) toast.error(wrong);
    else onFile(file);
  };
  const input = (ref: typeof pick, capture?: "environment") => (
    <input
      ref={ref}
      type="file"
      accept={TYPES}
      capture={capture}
      hidden
      onChange={(e) => {
        take(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );
  if (camera)
    return (
      <Camera
        onSnap={(file) => {
          setCamera(false);
          take(file);
        }}
        onClose={() => setCamera(false)}
      />
    );
  return (
    <div className="tt-cover">
      <Booklet code={code} name={name || "New tute"} cover={cover} width={64} />
      <div>
        <button type="button" className="tt-link" disabled={busy} onClick={() => pick.current?.click()}>
          {busy ? "Saving the cover" : cover ? "Choose another photo" : "Add a cover photo"}
        </button>
        <button type="button" className="tt-link" disabled={busy} onClick={() => (typeof navigator.mediaDevices?.getUserMedia === "function" ? setCamera(true) : shoot.current?.click())}>
          Take a photo
        </button>
        {cover && onRemove && (
          <button type="button" className="tt-link" disabled={busy} onClick={onRemove}>
            Remove the photo
          </button>
        )}
      </div>
      {input(pick)}
      {input(shoot, "environment")}
    </div>
  );
}

/** The camera inside the panel. It is switched off as soon as the panel closes. */
function Camera({ onSnap, onClose }: { onSnap: (file: File) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [side, setSide] = useState<"environment" | "user">("environment");
  const [state, setState] = useState<"opening" | "ready" | "refused">("opening");
  useEffect(() => {
    let stream: MediaStream | undefined;
    let gone = false;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: side }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false })
      .then(async (s) => {
        stream = s;
        if (gone || !video.current) return stop();
        video.current.srcObject = s;
        await video.current.play();
        if (!gone) setState("ready");
      })
      .catch(() => !gone && setState("refused"));
    return () => {
      gone = true;
      stop();
    };
  }, [side]);

  const snap = () => {
    const v = video.current;
    if (!v) return;
    // The middle of the picture, in the shape of a cover.
    const [w, h] = v.videoWidth / v.videoHeight > 0.77 ? [v.videoHeight * 0.77, v.videoHeight] : [v.videoWidth, v.videoWidth / 0.77];
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 935;
    canvas.getContext("2d")?.drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, 0, 0, 720, 935);
    canvas.toBlob((blob) => (blob ? onSnap(new File([blob], "cover.jpg", { type: "image/jpeg" })) : toast.error("The photo did not come out. Try again.")), "image/jpeg", 0.88);
  };

  return (
    <div className="tt-camera">
      {state === "refused" ? <p>The camera is blocked. Allow it for this site, or choose a photo instead.</p> : <video ref={video} playsInline muted aria-label="Camera" />}
      <div>
        <button type="button" className="tt-link" onClick={onClose}>
          Back
        </button>
        {state === "ready" && (
          <>
            <button
              type="button"
              className="tt-link"
              onClick={() => {
                setState("opening");
                setSide(side === "user" ? "environment" : "user");
              }}
            >
              Other camera
            </button>
            <button type="button" className="ps-pill" onClick={snap}>
              Take it
            </button>
          </>
        )}
      </div>
    </div>
  );
}
