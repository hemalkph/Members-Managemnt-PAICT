"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CameraIcon, XIcon } from "lucide-react";
import { normalizeWaPhone } from "@/lib/fees/phone";
import { HELP_KINDS, type HelpAnswer, type HelpStop } from "@/lib/help/types";
import { KIND_TINT } from "@/lib/issues/tint";
import { cn } from "@/lib/utils";
import { FIELD, FOCUS, MAIN, SOFT, useHelp } from "./frame";
import { useMyTickets } from "./my-tickets";

type Kind = (typeof HELP_KINDS)[number];
const EMPTY = { kind: "" as Kind | "", name: "", student_no: "", year: 0, phone: "", details: "" };
type Values = typeof EMPTY;

const firstWrong = (v: Values): keyof Values | null =>
  !v.kind ? "kind"
  : !v.name.trim() ? "name"
  : !/^([0-9]{4,10})?$/.test(v.student_no.trim()) ? "student_no"
  : !v.year ? "year"
  : !normalizeWaPhone(v.phone) ? "phone"
  : !v.details.trim() ? "details"
  : null;

/** A phone photo is several MB. This makes it a small JPEG, which also drops the place it was taken. */
async function shrink(file: File): Promise<Blob | null> {
  try {
    const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
    for (const [side, quality] of [[1800, 0.82], [1200, 0.7]] as const) {
      const scale = Math.min(1, side / Math.max(picture.width, picture.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(picture.width * scale));
      canvas.height = Math.max(1, Math.round(picture.height * scale));
      const c = canvas.getContext("2d")!;
      c.fillStyle = "#fff";
      c.fillRect(0, 0, canvas.width, canvas.height);
      c.drawImage(picture, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
      if (blob && blob.size <= 1_400_000) return blob;
    }
  } catch {
    // Not a picture this phone can open.
  }
  return null;
}

export function ReportForm({ open, years }: { open: boolean; years: number[] }) {
  const { t, kinds } = useHelp();
  const router = useRouter();
  const mine = useMyTickets();
  const form = useRef<HTMLFormElement>(null);
  /** One id for one report, so pressing Send again after a lost connection never makes a second ticket. */
  const id = useRef("");
  const [v, setV] = useState(EMPTY);
  const [wrong, setWrong] = useState<keyof Values | null>(null);
  const [stop, setStop] = useState<HelpStop | null>(null);
  const [have, setHave] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [photoBad, setPhotoBad] = useState(false);

  const set = (part: Partial<Values>) => {
    setV((old) => ({ ...old, ...part }));
    setStop(null);
    if (wrong && wrong in part) setWrong(null);
  };
  const dropPhoto = () => {
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto(null);
  };

  async function send(other: boolean) {
    setBusy(true);
    setStop(null);
    id.current ||= crypto.randomUUID();
    const body = new FormData();
    body.set("report", JSON.stringify({ ...v, id: id.current, other }));
    if (photo) body.set("photo", photo.blob, "photo.jpg");
    let answer: HelpAnswer;
    try {
      answer = await (await fetch("/api/help", { method: "POST", body })).json();
    } catch {
      answer = { stop: "failed" };
    }
    if ("link" in answer) {
      // Stays busy until the ticket's page is there.
      router.push(`/${answer.link}${answer.photo ? "" : "?photo=lost"}`);
      return;
    }
    setBusy(false);
    if ("have" in answer) setHave(answer.have);
    else setStop(answer.stop);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const field = firstWrong(v);
    setWrong(field);
    if (field) form.current?.querySelector<HTMLElement>(`[name=${field}]`)?.focus();
    else void send(false);
  }

  const problem = (field: keyof Values) =>
    wrong === field && (
      <p id={`${field}-wrong`} role="alert" className="text-destructive text-sm">
        {t.need[field]}
      </p>
    );
  const input = (field: "name" | "student_no" | "phone") => ({
    name: field,
    value: v[field],
    onChange: (e: { target: { value: string } }) => set({ [field]: e.target.value }),
    "aria-invalid": wrong === field,
    "aria-describedby": wrong === field ? `${field}-wrong` : undefined,
    className: cn(FIELD, "h-11"),
  });

  if (have) {
    const link = mine.find((m) => m.ticket === have)?.link;
    return (
      <section className="grid gap-5">
        <div>
          <h1 className="text-xl font-medium">{t.haveTitle}</h1>
          <p className="text-muted-foreground mt-1">{t.haveText}</p>
        </div>
        <p className={cn("rounded-lg px-4 py-3 text-lg font-medium tabular-nums", v.kind && KIND_TINT[v.kind])}>
          {link ? <Link href={`/${link}`} className={cn("rounded underline underline-offset-4", FOCUS)}>{have}</Link> : have}
        </p>
        {stop && <p role="alert" className="text-destructive">{t.stop[stop]}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={SOFT} disabled={busy} onClick={() => void send(true)}>
            {busy ? t.sending : t.haveOther}
          </button>
          <button type="button" className={cn(SOFT, "border-transparent bg-transparent")} onClick={() => setHave(null)}>
            {t.haveBack}
          </button>
        </div>
      </section>
    );
  }

  return (
    <>
      <h1 className="text-xl font-medium">{t.title}</h1>
      {!open ? (
        <p role="status" className="bg-muted mt-4 rounded-lg px-4 py-3">{t.stop.closed}</p>
      ) : (
        <>
          <p className="text-muted-foreground mt-1">{t.intro}</p>
          <form ref={form} noValidate onSubmit={submit} className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-5">
            <fieldset className="grid gap-2">
              <legend className="mb-2">{t.about}</legend>
              <div className="flex flex-wrap gap-2">
                {HELP_KINDS.map((k) => (
                  <Choice key={k} name="kind" checked={v.kind === k} onPick={() => set({ kind: k })} className={KIND_TINT[k]}>
                    {kinds[k]}
                  </Choice>
                ))}
              </div>
              {problem("kind")}
            </fieldset>

            <Field label={t.name} hint={t.nameHint} wrong={problem("name")}>
              <input {...input("name")} autoComplete="name" maxLength={160} />
            </Field>
            <Field label={t.sid} hint={t.sidHint} wrong={problem("student_no")}>
              <input {...input("student_no")} inputMode="numeric" autoComplete="off" maxLength={10} />
            </Field>
            <fieldset className="grid gap-2">
              <legend className="mb-2">{t.year}</legend>
              <div className="flex flex-wrap gap-2">
                {years.map((y) => (
                  <Choice key={y} name="year" checked={v.year === y} onPick={() => set({ year: y })} className="bg-muted tabular-nums">
                    {y}
                  </Choice>
                ))}
              </div>
              {problem("year")}
            </fieldset>
            <Field label={t.phone} wrong={problem("phone")}>
              <input {...input("phone")} type="tel" inputMode="tel" autoComplete="tel" maxLength={30} placeholder="077 123 4567" />
            </Field>
            <Field label={t.wrong} hint={v.kind ? t.wrongHint[v.kind] : undefined} wrong={problem("details")}>
              <textarea
                name="details"
                rows={4}
                maxLength={1000}
                value={v.details}
                onChange={(e) => set({ details: e.target.value })}
                aria-invalid={wrong === "details"}
                aria-describedby={wrong === "details" ? "details-wrong" : undefined}
                className={cn(FIELD, "min-h-28 py-2")}
              />
            </Field>

            <div className="grid gap-2">
              {photo ? (
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a picture still on the phone */}
                  <img src={photo.url} alt="" className="size-16 rounded-lg border object-cover" />
                  <button type="button" onClick={dropPhoto} className={cn("hover:bg-accent text-muted-foreground inline-flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm", FOCUS)}>
                    <XIcon className="size-4" /> {t.photoRemove}
                  </button>
                </div>
              ) : (
                <label className="hover:bg-accent focus-within:ring-ring flex min-h-11 w-fit cursor-pointer items-center gap-2.5 rounded-lg border border-dashed px-3 py-1.5 transition-colors focus-within:ring-2">
                  <CameraIcon className="text-muted-foreground size-5 shrink-0" />
                  <span className="leading-snug">
                    {t.photo}
                    <span className="text-muted-foreground block text-sm">{t.photoHint}</span>
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      const blob = await shrink(file);
                      setPhotoBad(!blob);
                      if (blob) setPhoto({ blob, url: URL.createObjectURL(blob) });
                    }}
                  />
                </label>
              )}
              {photoBad && !photo && <p role="alert" className="text-destructive text-sm">{t.photoBad}</p>}
            </div>

            {stop && <p role="alert" className="text-destructive">{t.stop[stop]}</p>}
            <button type="submit" disabled={busy} className={cn(MAIN, "min-w-32 justify-self-end")}>
              {busy ? t.sending : t.send}
            </button>
          </form>
        </>
      )}
      {mine.length > 0 && (
        <section className="mt-10 border-t pt-5">
          <h2 className="text-muted-foreground text-sm">{t.yours}</h2>
          <ul className="mt-1">
            {mine.map((m) => (
              <li key={m.link}>
                <Link href={`/${m.link}`} prefetch={false} className={cn("inline-flex h-11 items-center rounded tabular-nums underline underline-offset-4", FOCUS)}>
                  {m.ticket}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Field({ label, hint, wrong, children }: { label: string; hint?: string; wrong: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label className="grid gap-1.5">
        <span>
          {label}
          {hint && <span className="text-muted-foreground block text-sm">{hint}</span>}
        </span>
        {children}
      </label>
      {wrong}
    </div>
  );
}

function Choice({ name, checked, onPick, className, children }: { name: string; checked: boolean; onPick: () => void; className: string; children: ReactNode }) {
  return (
    <label className="cursor-pointer">
      <input type="radio" name={name} checked={checked} onChange={onPick} className="peer sr-only" />
      <span
        className={cn(
          "peer-checked:outline-primary peer-focus-visible:ring-ring inline-flex min-h-11 items-center rounded-lg px-3.5 py-1.5 outline-2 outline-offset-2 outline-transparent transition-[outline-color] peer-checked:font-medium peer-focus-visible:ring-2",
          className,
        )}
      >
        {children}
      </span>
    </label>
  );
}
