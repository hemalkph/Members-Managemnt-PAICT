"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { trayCode } from "@/lib/post/contents";
import type { PostLabelData } from "@/lib/post/queries";
import { geometry, MIN_FONT_PT, slotCode, STANDARD_MIN_PT, type LabelGroup, type SheetCell, type SheetLayout } from "@/lib/post/sheets";
import "./label-sheet.css";

const styles = {
  address: "pl-address",
  band: "pl-band",
  body: "pl-body",
  box: "pl-box",
  cell: "pl-cell",
  code: "pl-code",
  cut: "pl-cut",
  divider: "pl-divider",
  flag: "pl-flag",
  foot: "pl-foot",
  form: "pl-form",
  head: "pl-head",
  hit: "pl-hit",
  label: "pl-label",
  measure: "pl-measure",
  name: "pl-name",
  picked: "pl-picked",
  preview: "pl-preview",
  printRoot: "pl-print-root",
  right: "pl-right",
  row: "pl-row",
  rows: "pl-rows",
  ruler: "pl-ruler",
  rulerBar: "pl-ruler-bar",
  sheet: "pl-sheet",
  tick: "pl-tick",
  tight: "pl-tight",
  val: "pl-val",
  wide: "pl-wide",
} as const;

/** sender: the team's own details, so there is no reference or parcel code. */
export type StudioLabel = PostLabelData & { code: string; letter: string; sender?: true; /** Only from the Label studio, when somebody asked for them on the label. */ tutes?: string };

/** ok: fits at 9 pt or more. small: fits between 8 and 9 pt. tight: fits only with less air, needs approval.
 *  overflow: does not fit even then, so the text or the grid must change. */
export type Fit = { pt: number; state: "ok" | "small" | "tight" | "overflow" };

export const withCodes = <T extends PostLabelData>(labels: T[], round: number): (T & { code: string; letter: string })[] =>
  labels.map((l) => {
    const letter = trayCode(round, l.tray);
    return { ...l, letter, code: slotCode(letter, l.slot) };
  });

/** Trays in order, each a group of labels in slot order. */
export function groupsOf(labels: StudioLabel[]): LabelGroup[] {
  const groups = new Map<number, LabelGroup>();
  for (const l of [...labels].sort((a, b) => a.tray - b.tray || a.slot - b.slot)) {
    let g = groups.get(l.tray);
    if (!g) groups.set(l.tray, (g = { tray: l.letter, kind: l.special ? "special" : "bulk", labels: [] }));
    g.labels.push({ parcelId: l.id, tray: l.letter, code: l.code, rev: l.label_rev });
  }
  return [...groups.values()];
}

export function sheetVars(layout: SheetLayout): CSSProperties {
  const g = geometry(layout);
  return {
    "--page-w": g.pageW,
    "--page-h": g.pageH,
    "--cell-w": g.cellW,
    "--cell-h": g.cellH,
    "--margin": layout.margin,
    "--gap": layout.gap,
    "--cols": layout.cols,
    "--rows": layout.rows,
  } as CSSProperties;
}

const phones = (l: Pick<PostLabelData, "phone1" | "phone2">) => [l.phone1, l.phone2].filter(Boolean).join(" / ");

const TITLE = { classic: ["Receiver Details", "Sender Details"], city: ["To", "From"], form: ["To", "From"] } as const;

/** One label as it prints. No notes or payment details ever appear here, and tutes only when the Label studio was told to.
 *  [data-rows] holds everything the fit check measures; the heading keeps one size across a sheet. */
export function LabelFace({ label, layout, pt }: { label: StudioLabel; layout: SheetLayout; pt?: number }) {
  const f = layout.fields;
  const title = TITLE[layout.design][label.sender ? 1 : 0];
  const ref = label.sender ? "" : [f.ref && label.ref, label.tutes].filter(Boolean).join(" · ");
  const code = layout.showSlot && !label.sender ? label.code : "";
  const tel = f.tel ? phones(label) : "";
  const city = f.city ? label.city : "";
  const style = { "--pt": pt ?? layout.fontPt, "--head-pt": layout.fontPt } as CSSProperties;

  if (layout.design === "city")
    return (
      <div className={styles.label} style={style}>
        <div className={styles.band}>
          <span>{title}</span>
          <b>{city}</b>
        </div>
        <div className={styles.body} data-rows>
          {f.name && <div className={styles.name}>{label.name}</div>}
          {f.address && <div className={styles.address}>{label.address}</div>}
          {(tel || ref || code) && (
            <div className={styles.foot}>
              {tel && <span>{tel}</span>}
              {(ref || code) && <span>{[ref, code].filter(Boolean).join(" · ")}</span>}
            </div>
          )}
        </div>
      </div>
    );

  if (layout.design === "form") {
    const small = [f.city && ["City", city], f.tel && ["Phone", tel.replace(" / ", "\n")], ref && ["Reference", ref], code && ["Parcel", code]].filter(
      (x): x is [string, string] => Array.isArray(x),
    );
    // Two short boxes to a row; an odd one out, and every sender box, takes the whole row.
    const wide = (i: number) => label.sender || (small.length % 2 === 1 && i === small.length - 1);
    return (
      <div className={styles.label} style={style}>
        <div className={styles.form} data-rows>
          {f.name && <Box title={title} value={label.name} wide />}
          {f.address && <Box title="Address" value={label.address} wide />}
          {small.map(([k, v], i) => (
            <Box key={k} title={k} value={v} wide={wide(i)} right={!wide(i) && i % 2 === 1} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.label} style={style}>
      <div className={styles.head}>{title}</div>
      <div className={styles.rows} data-rows>
        {f.name && <Row title="NAME" value={label.name} />}
        {f.address && <Row title="ADDRESS" value={label.address} />}
        {f.city && <Row title="CITY" value={label.city} />}
        {!label.sender && (f.ref || ref || layout.showSlot) && <Row title="REF No" value={ref} end={code} />}
        {f.tel && <Row title="TEL" value={tel} />}
      </div>
    </div>
  );
}

const Row = ({ title, value, end }: { title: string; value: string; end?: string }) => (
  <div className={styles.row}>
    <span>{title} :</span>
    <b className={styles.val}>
      <span>{value}</span>
      {end && <span className={styles.code}>{end}</span>}
    </b>
  </div>
);

const Box = ({ title, value, wide, right }: { title: string; value: string; wide?: boolean; right?: boolean }) => (
  <div className={`${styles.box} ${wide ? styles.wide : ""} ${right ? styles.right : ""}`}>
    <span>{title}</span>
    <b>{value}</b>
  </div>
);

type PageProps = {
  cells: SheetCell[];
  byId: Map<string, StudioLabel>;
  layout: SheetLayout;
  fits?: Map<string, Fit>;
  /** Labels approved (or allowed) to print with less air. */
  tight?: Set<string>;
  flagged?: Set<string>;
  picked?: string | null;
  onPick?: (label: StudioLabel) => void;
  pageLabel?: string;
};

/** One A4 sheet. An empty position is an empty element: no hidden text, nothing for a PDF to pick up. */
export function SheetPage({ cells, byId, layout, fits, tight, flagged, picked, onPick, pageLabel }: PageProps) {
  return (
    <div className={`${styles.sheet} ${layout.cutLines ? styles.cut : ""}`} style={sheetVars(layout)} aria-label={pageLabel}>
      {cells.map((c, i) => {
        if (c === null) return <div key={i} className={styles.cell} aria-hidden />;
        if (c.type === "divider")
          return (
            <div key={i} className={styles.cell}>
              <div className={styles.divider}>Tray {c.tray}</div>
            </div>
          );
        const l = byId.get(c.parcelId);
        if (!l) return <div key={i} className={styles.cell} aria-hidden />;
        const cls = [
          styles.cell,
          tight?.has(l.id) ? styles.tight : "",
          onPick ? styles.hit : "",
          flagged?.has(l.id) ? styles.flag : "",
          picked === l.id ? styles.picked : "",
        ].join(" ");
        const face = <LabelFace label={l} layout={layout} pt={fits?.get(l.id)?.pt} />;
        return onPick ? (
          <div
            key={i}
            className={cls}
            role="button"
            tabIndex={0}
            aria-label={`Open label ${l.code}`}
            data-label={l.id}
            onClick={() => onPick(l)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(l))}
          >
            {face}
          </div>
        ) : (
          <div key={i} className={cls}>
            {face}
          </div>
        );
      })}
    </div>
  );
}

/** The scaled on-screen copy of a sheet. */
export function PreviewPage({ zoom, ...props }: PageProps & { zoom: number }) {
  return (
    <div className={styles.preview} style={{ "--zoom": zoom } as CSSProperties}>
      <SheetPage {...props} />
    </div>
  );
}

/** Scale that fits an A4 sheet into the width of its container. */
export function useSheetZoom(layout: SheetLayout) {
  const ref = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0.5);
  const pageW = geometry(layout).pageW;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mmToPx = 96 / 25.4;
    const update = () => setZoom(Math.min(1, el.clientWidth / (pageW * mmToPx)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageW]);
  return { ref, zoom };
}

/** A test sheet: made-up long addresses in three scripts and a 50 mm bar to measure after printing. */
export const SAMPLE_LABELS: StudioLabel[] = [
  ["Sample Learner One", "No 45/2B, Temple Road, Second Lane,\nNear the Junction, Pahala Walawwa", "Ambalangoda", "SAMPLE-001"],
  ["නියැදි ශිෂ්‍යයා", "අංක 12/4, පන්සල් පාර,\nදෙවන පටුමග, පහළ වලව්ව", "අම්බලන්ගොඩ", "SAMPLE-002"],
  ["மாதிரி மாணவர்", "இல. 12/4, கோவில் வீதி,\nஇரண்டாம் ஒழுங்கை", "அம்பலாங்கொடை", "SAMPLE-003"],
].map(([name, address, city, ref], i) => ({
  id: `sample-${i + 1}`,
  tray: 1,
  slot: i + 1,
  special: false,
  name,
  address,
  city,
  phone1: "0700000000",
  phone2: i === 0 ? "0700000001" : null,
  ref,
  label_rev: 1,
  letter: "T",
  code: slotCode("T", i + 1),
}));

export function RulerCell() {
  return (
    <div className={styles.ruler}>
      <span>This bar should measure exactly 50 mm.</span>
      <div className={styles.rulerBar}>
        {Array.from({ length: 6 }, (_, i) => (
          <i key={i} className={styles.tick} />
        ))}
      </div>
      <span>If not, set the print scale to 100% (Actual size).</span>
    </div>
  );
}

/** The test sheet: sample labels, then the ruler, then empty cells. */
export function TestSheet({ layout }: { layout: SheetLayout }) {
  const per = layout.cols * layout.rows;
  return (
    <div className={`${styles.sheet} ${layout.cutLines ? styles.cut : ""}`} style={sheetVars(layout)}>
      {Array.from({ length: per }, (_, i) => (
        <div key={i} className={styles.cell} aria-hidden={i > SAMPLE_LABELS.length}>
          {i < SAMPLE_LABELS.length ? <LabelFace label={SAMPLE_LABELS[i]} layout={layout} /> : i === SAMPLE_LABELS.length ? <RulerCell /> : null}
        </div>
      ))}
    </div>
  );
}

/** Puts the print copy straight under body, opens the print dialog once fonts are in and calls onDone after.
 *  Closing the dialog only calls onDone: it never marks anything printed or applied. */
export function PrintPortal({ orientation, children, onDone }: { orientation: SheetLayout["orientation"]; children: ReactNode; onDone: () => void }) {
  const done = useRef(onDone);
  useLayoutEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    let cancelled = false;
    const after = () => done.current();
    window.addEventListener("afterprint", after, { once: true });
    void document.fonts.ready.then(() =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!cancelled) window.print();
        }),
      ),
    );
    return () => {
      cancelled = true;
      window.removeEventListener("afterprint", after);
    };
  }, []);
  return createPortal(
    <div className={styles.printRoot} data-print-root>
      <style>{`@page { size: A4 ${orientation}; margin: 0; } @media print { body > *:not([data-print-root]) { display: none !important; } }`}</style>
      {children}
    </div>,
    document.body,
  );
}

const CHUNK = 80;

/**
 * The fit check. Renders labels at real size in a hidden room, a chunk at a time, after the fonts load.
 * Each label shrinks in half-point steps from the layout size down to 8 pt; if it still overflows it is
 * tried with less air (tight), and failing that it is reported as overflowing. Remount (key) to recheck.
 */
export function FitProbe({ labels, layout, onDone }: { labels: StudioLabel[]; layout: SheetLayout; onDone: (fits: Map<string, Fit>) => void }) {
  const [start, setStart] = useState<number | null>(null);
  const room = useRef<HTMLDivElement>(null);
  const results = useRef(new Map<string, Fit>());
  const report = useRef(onDone);
  useLayoutEffect(() => {
    report.current = onDone;
  });

  useEffect(() => {
    let live = true;
    void document.fonts.ready.then(() => live && setStart(0));
    return () => {
      live = false;
    };
  }, []);

  useLayoutEffect(() => {
    if (start === null) return;
    if (start >= labels.length) {
      report.current(results.current);
      return;
    }
    if (!room.current) return;
    for (const cell of room.current.querySelectorAll<HTMLElement>("[data-probe]")) {
      const face = cell.firstElementChild as HTMLElement;
      const rows = cell.querySelector<HTMLElement>("[data-rows]")!;
      // Where the text really ends, with about 0.4 mm of headroom so rounding in a printer driver can't
      // push the last line under the edge.
      const over = () => {
        const box = rows.getBoundingClientRect();
        let end = box.top;
        for (const child of rows.children) end = Math.max(end, child.getBoundingClientRect().bottom);
        return end > box.bottom - 1.5 || rows.scrollWidth > rows.clientWidth + 0.5;
      };
      let fit: Fit | null = null;
      for (let pt = layout.fontPt; pt >= MIN_FONT_PT; pt -= 0.5) {
        face.style.setProperty("--pt", String(pt));
        if (!over()) {
          fit = { pt, state: pt >= STANDARD_MIN_PT ? "ok" : "small" };
          break;
        }
      }
      if (!fit) {
        cell.classList.add(styles.tight);
        face.style.setProperty("--pt", String(MIN_FONT_PT));
        fit = { pt: MIN_FONT_PT, state: over() ? "overflow" : "tight" };
      }
      results.current.set(cell.dataset.probe!, fit);
    }
    const id = requestAnimationFrame(() => setStart(start + CHUNK));
    return () => cancelAnimationFrame(id);
  }, [start, labels.length, layout.fontPt]);

  if (start === null || start >= labels.length) return null;
  // Straight under body, so a labels view that is hidden right now is still measured.
  return createPortal(
    <div ref={room} className={styles.measure} style={sheetVars(layout)} aria-hidden>
      {labels.slice(start, start + CHUNK).map((l) => (
        <div key={l.id} className={styles.cell} data-probe={l.id}>
          <LabelFace label={l} layout={layout} />
        </div>
      ))}
    </div>,
    document.body,
  );
}

/** Identifies one label's printed text at one cell size, for a tight-fit approval. */
export async function fitKey(l: StudioLabel, layout: SheetLayout) {
  const g = geometry(layout);
  // Approvals are saved by this key, so a label without tutes must keep the key it always had.
  const text = JSON.stringify([layout.design, g.cellW, g.cellH, layout.fields, layout.showSlot, l.name, l.address, l.city, l.ref, l.phone1, l.phone2, ...(l.tutes ? [l.tutes] : [])]);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A short stable signature for deciding when to recheck fits. */
export function signature(labels: StudioLabel[], layout: SheetLayout) {
  let h = 2166136261;
  const s = JSON.stringify(layout) + labels.map((l) => [l.id, l.name, l.address, l.city, l.ref, l.phone1, l.phone2, l.code, l.tutes].join("\u0001")).join("\u0002");
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return `${labels.length}:${(h >>> 0).toString(36)}`;
}
