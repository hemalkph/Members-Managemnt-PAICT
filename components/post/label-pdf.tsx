"use client";

import type { ComponentProps } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { SheetPage } from "@/components/post/label-sheet";
import { geometry, type SheetCell } from "@/lib/post/sheets";

const DPI = 300;

/** The label styles, for a picture that can't see the page's own. Labels never use Tailwind classes. */
const labelCss = () =>
  "*{box-sizing:border-box;margin:0;padding:0;border:0 solid}" +
  [...document.styleSheets]
    // A style sheet of another site, such as a browser extension's, can't be read.
    .filter((s) => !s.href || new URL(s.href).origin === location.origin)
    .flatMap((s) => [...s.cssRules])
    .filter((r) => r instanceof CSSStyleRule && r.selectorText.startsWith(".pl-"))
    .map((r) => r.cssText)
    .join("");

/**
 * Label sheets as one PDF file. Each sheet is a picture of the same page the print window gets, because the PDF
 * library can't shape Sinhala or Tamil letters itself.
 */
export async function sheetsPdf(title: string, sheets: SheetCell[][], page: Omit<ComponentProps<typeof SheetPage>, "cells">): Promise<Uint8Array<ArrayBuffer>> {
  const { concatTransformationMatrix, drawObject, PDFDocument, PDFName, popGraphicsState, pushGraphicsState } = await import("pdf-lib");
  const { pageW, pageH } = geometry(page.layout);
  const [width, height] = [pageW, pageH].map((mm) => Math.round((mm / 25.4) * DPI));
  const [w, h] = [pageW, pageH].map((mm) => (mm / 25.4) * 72);
  const pdf = await PDFDocument.create();
  pdf.setTitle(title, { showInWindowTitleBar: true });

  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width, height });
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const css = labelCss();
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    flushSync(() => root.render(sheets.map((cells, i) => <SheetPage key={i} {...page} cells={cells} />)));
    for (const sheet of host.children) {
      // A picture is XML, which refuses the invisible characters that Excel cells sometimes hold.
      const html = new XMLSerializer().serializeToString(sheet).replace(/(?![\n\r\t])\p{Cc}/gu, "");
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${(width / DPI) * 96} ${(height / DPI) * 96}"><style>${css}</style><foreignObject width="100%" height="100%">${html}</foreignObject></svg>`,
      )}`;
      await img.decode();
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0);
      // Labels are black on white, so one channel holds the whole picture.
      const rgba = ctx.getImageData(0, 0, width, height).data;
      const grey = new Uint8Array(width * height);
      for (let i = 0; i < grey.length; i++) grey[i] = rgba[i * 4];

      const picture = pdf.context.flateStream(grey, { Type: "XObject", Subtype: "Image", Width: width, Height: height, ColorSpace: "DeviceGray", BitsPerComponent: 8 });
      const paper = pdf.addPage([w, h]);
      paper.node.setXObject(PDFName.of("Sheet"), pdf.context.register(picture));
      paper.pushOperators(pushGraphicsState(), concatTransformationMatrix(w, 0, 0, h, 0, 0), drawObject("Sheet"), popGraphicsState());
    }
  } finally {
    root.unmount();
  }
  return new Uint8Array(await pdf.save());
}
