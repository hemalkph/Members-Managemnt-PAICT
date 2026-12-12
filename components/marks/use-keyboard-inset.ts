"use client";

import { useEffect, useState } from "react";

/** How much of the bottom of the page the phone keyboard covers, in px. */
export function useKeyboardInset(watch: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!watch || !view) return;
    const measure = () => setInset(Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)));
    view.addEventListener("resize", measure);
    view.addEventListener("scroll", measure);
    return () => {
      view.removeEventListener("resize", measure);
      view.removeEventListener("scroll", measure);
    };
  }, [watch]);
  return watch ? inset : 0;
}
