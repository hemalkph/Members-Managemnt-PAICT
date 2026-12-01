import type { CSSProperties, ReactNode } from "react";
import { formatLKR } from "@/lib/core/format";
import type { ReceiptLines } from "./receipt-lines";

// Drawn by next/og (Satori): flexbox only, and every box with several children needs display: flex.
export const RECEIPT_IMAGE_WIDTH = 600;
const INK = "#1e293b";
const MUTED = "#64748b";
const PAPER = "#fdfcf7";
const QUIET = 8; // barcode quiet zone, in narrow-bar units, each side
const REF_CHARS_PER_LINE = 44;

/** Height that fits this receipt: fixed parts plus the optional and wrapping lines. */
export function receiptImageHeight(r: ReceiptLines): number {
  const refLines = r.reference ? Math.ceil(r.reference.length / REF_CHARS_PER_LINE) : 0;
  return 900 + (r.salary ? 34 : 0) + (r.work ? 34 : 0) + refLines * 22;
}

const col = (style: CSSProperties = {}): CSSProperties => ({ display: "flex", flexDirection: "column", ...style });

const Rule = ({ double = false }: { double?: boolean }) =>
  double ? (
    <div style={col({ margin: "16px 0", gap: 3 })}>
      <div style={{ height: 2, background: "#94a3b8" }} />
      <div style={{ height: 2, background: "#94a3b8" }} />
    </div>
  ) : (
    <div style={{ margin: "16px 0", borderTop: "2px dashed #94a3b8" }} />
  );

const Line = ({ label, value }: { label: string; value: ReactNode }) => (
  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 19, lineHeight: "34px" }}>
    <span>{label}</span>
    <span>{value}</span>
  </div>
);

export function ReceiptImage({ r, organisation, logo }: { r: ReceiptLines; organisation: string; logo: string }) {
  const last = r.bars[r.bars.length - 1];
  const units = (last ? last.x + last.w : 0) + QUIET * 2;
  const pct = (n: number) => `${(n / units) * 100}%`;

  return (
    <div
      style={col({
        width: "100%",
        height: "100%",
        padding: "40px 44px",
        background: PAPER,
        color: INK,
        textTransform: "uppercase",
        letterSpacing: 1,
      })}
    >
      <div style={col({ alignItems: "center", gap: 4 })}>
        {/* eslint-disable-next-line @next/next/no-img-element -- next/og renders a plain img */}
        <img src={logo} height={52} width={84} alt="" />
        <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: 6, marginTop: 6 }}>PA ICT</div>
        <div style={{ fontSize: 15, color: MUTED, textTransform: "none", letterSpacing: 0 }}>{organisation}</div>
        <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: 4, marginTop: 12 }}>*** Salary receipt ***</div>
      </div>

      <Rule />
      <Line label="Receipt no" value={r.payslipNo} />
      <Line label="Paid on" value={r.paidOn} />
      <Line label="Month" value={r.monthLabel} />
      <Line label="Paid to" value={r.firstName} />
      {(r.salary || r.work) && <Rule />}
      {r.salary && <Line label="Salary" value={r.salary} />}
      {r.work && <Line label={`Work ×${r.items}`} value={r.work} />}
      <Rule double />

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ fontSize: 22, fontWeight: 700 }}>Total</span>
        <span style={{ fontSize: 36, fontWeight: 700 }}>{formatLKR(r.total)}</span>
      </div>
      {r.reference && (
        <div style={{ fontSize: 15, color: MUTED, marginTop: 4, textTransform: "none", lineHeight: "22px" }}>
          {`Ref: ${r.reference}`}
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "center", margin: "28px 0 8px" }}>
        <div
          style={{
            display: "flex",
            border: "5px solid #047857",
            borderRadius: 10,
            color: "#047857",
            fontSize: 38,
            fontWeight: 900,
            letterSpacing: 10,
            padding: "2px 10px 2px 20px",
            transform: "rotate(-12deg)",
            opacity: 0.85,
          }}
        >
          PAID
        </div>
      </div>

      <Rule />
      <div style={col({ alignItems: "center", gap: 8, marginTop: 8 })}>
        <div style={{ display: "flex", position: "relative", width: "100%", height: 64 }}>
          {r.bars.map((b) => (
            <div
              key={b.x}
              style={{
                position: "absolute",
                left: pct(b.x + QUIET),
                width: pct(b.w),
                top: 0,
                bottom: 0,
                background: INK,
              }}
            />
          ))}
        </div>
        <div style={{ fontSize: 14, letterSpacing: 6, color: MUTED }}>{r.payslipNo}</div>
      </div>

      <div style={col({ alignItems: "center", marginTop: 24, gap: 2 })}>
        <div style={{ fontSize: 16, fontWeight: 700 }}>Thank you for your work</div>
        <div style={{ fontSize: 14, color: MUTED, textTransform: "none", letterSpacing: 0 }}>
          Keep this receipt for your records
        </div>
        <div style={{ fontSize: 14, color: "#94a3b8", letterSpacing: 10, marginTop: 8 }}>* * *</div>
      </div>
    </div>
  );
}
