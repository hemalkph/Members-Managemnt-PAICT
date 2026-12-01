import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { NextResponse, type NextRequest } from "next/server";
import { PAYSLIP_ORGANISATION } from "@/lib/core/config";
import { RECEIPT_IMAGE_WIDTH, ReceiptImage, receiptImageHeight } from "../receipt-image";
import { receiptFileName } from "../receipt-file-name";
import { loadReceipt } from "../receipt-lines";

/**
 * The paid receipt as a PNG, for members to save. Same data as the page, never cached:
 * once the payslip is marked not paid, this returns 404.
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/receipt/[token]/image">) {
  const { token } = await ctx.params;
  const r = await loadReceipt(token);
  if (r === "void") return new NextResponse(null, { status: 404 });
  if (r === "error") return new NextResponse(null, { status: 503 });

  const logo = await readFile(join(process.cwd(), "public/logo.png"));
  return new ImageResponse(
    <ReceiptImage r={r} organisation={PAYSLIP_ORGANISATION} logo={`data:image/png;base64,${logo.toString("base64")}`} />,
    {
      width: RECEIPT_IMAGE_WIDTH,
      height: receiptImageHeight(r),
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="${receiptFileName(r.payslipNo)}"`,
        "X-Robots-Tag": "noindex, nofollow",
      },
    },
  );
}
