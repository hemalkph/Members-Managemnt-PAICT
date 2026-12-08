"use client";

import { useEffect } from "react";
import { canRefract } from "@/lib/fx/refract";

// Displacement map, baked once: grey (no shift) in the middle, red and green ramps at the edges, so what
// shows through a `.glass-refract` surface bends near its rim like the edge of a lens.
const MAP = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" preserveAspectRatio="none"><defs><linearGradient id="r" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#ff0000"/><stop offset=".16" stop-color="#800000"/><stop offset=".84" stop-color="#800000"/><stop offset="1" stop-color="#000000"/></linearGradient><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#00ff00"/><stop offset=".22" stop-color="#008000"/><stop offset=".78" stop-color="#008000"/><stop offset="1" stop-color="#000000"/></linearGradient></defs><rect width="100" height="100" fill="url(#r)"/><rect width="100" height="100" fill="url(#g)" style="mix-blend-mode:screen"/></svg>`,
)}`;

/**
 * The one SVG filter behind every refracting glass rim, mounted once in the app shell.
 * Marks `<html data-refract>` where the browser can draw it, so `.glass-refract` only asks for it there.
 */
export function LiquidRim() {
  useEffect(() => {
    if (canRefract(navigator as Navigator & Parameters<typeof canRefract>[0])) {
      document.documentElement.dataset.refract = "";
    }
  }, []);

  return (
    <svg aria-hidden width="0" height="0" className="pointer-events-none absolute size-0 overflow-hidden">
      <filter
        id="liquid-rim"
        x="0"
        y="0"
        width="1"
        height="1"
        filterUnits="objectBoundingBox"
        primitiveUnits="objectBoundingBox"
        colorInterpolationFilters="sRGB"
      >
        <feImage href={MAP} x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale="0.05" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}
