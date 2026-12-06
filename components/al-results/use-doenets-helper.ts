"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { APP_SOURCE, readHelperMessage, type HelperJob, type HelperMessage } from "@/lib/al-results/doenets-helper";
import { DOENETS_RESULTS_URL } from "@/lib/al-results/types";

const AUTO_CHECK_KEY = "paict-doenets-auto-check";

export type DoenetsHelper = {
  /** Installed helper version, or null when it isn't installed in this browser. */
  version: string | null;
  /** A doenets.lk tab with the helper answered in the last few seconds. */
  tabOpen: boolean;
  /** Check the next student as soon as they open (only when the doenets.lk tab is open). */
  autoCheck: boolean;
  setAutoCheck: (on: boolean) => void;
  /** Send a student to the doenets.lk tab, opening it if it isn't open. Call from a click. */
  check: (job: HelperJob) => void;
  /** Listen for results and notices; returns an unsubscribe function. */
  subscribe: (fn: (msg: Exclude<HelperMessage, { type: "state" }>) => void) => () => void;
};

export function useDoenetsHelper(): DoenetsHelper {
  const [version, setVersion] = useState<string | null>(null);
  const [tabOpen, setTabOpen] = useState(false);
  const [autoCheck, setAutoCheckState] = useState(true);
  const listeners = useRef(new Set<(msg: Exclude<HelperMessage, { type: "state" }>) => void>());

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from this device
      setAutoCheckState(window.localStorage.getItem(AUTO_CHECK_KEY) !== "0");
    } catch {
      // keep the default
    }

    function onMessage(e: MessageEvent) {
      if (e.source !== window || e.origin !== window.location.origin) return;
      const msg = readHelperMessage(e.data);
      if (!msg) return;
      if (msg.type === "state") {
        setVersion(msg.version);
        setTabOpen(msg.tabOpen);
      } else {
        listeners.current.forEach((fn) => fn(msg));
      }
    }
    window.addEventListener("message", onMessage);
    window.postMessage({ source: APP_SOURCE, type: "hello" }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const setAutoCheck = useCallback((on: boolean) => {
    setAutoCheckState(on);
    try {
      window.localStorage.setItem(AUTO_CHECK_KEY, on ? "1" : "0");
    } catch {
      // ignore
    }
  }, []);

  const check = useCallback(
    (job: HelperJob) => {
      window.postMessage({ source: APP_SOURCE, type: "check", job }, window.location.origin);
      // The open tab refills itself; otherwise open one, which picks the job up when it loads.
      if (!tabOpen) window.open(DOENETS_RESULTS_URL, "_blank", "noopener,noreferrer");
    },
    [tabOpen],
  );

  const subscribe = useCallback((fn: (msg: Exclude<HelperMessage, { type: "state" }>) => void) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);

  return { version, tabOpen, autoCheck, setAutoCheck, check, subscribe };
}
