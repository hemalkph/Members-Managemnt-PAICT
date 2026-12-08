export type ReviewKeyAction = "next" | "prev" | "approve" | "sendBack";

type KeyLike = { key: string; target: EventTarget | null; metaKey: boolean; ctrlKey: boolean; altKey: boolean };

const typing = (t: EventTarget | null) => {
  const el = t as { tagName?: string; isContentEditable?: boolean } | null;
  return !!el && (el.isContentEditable === true || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName ?? ""));
};

const OVERLAY = '[role="dialog"], [role="alertdialog"], [data-radix-popper-content-wrapper]';

/** The dialog or popover a key press comes from, if any. */
const overlayOf = (t: EventTarget | null) =>
  (t as { closest?: (s: string) => unknown } | null)?.closest?.(OVERLAY) ?? null;

/**
 * What a key does in Work review; nothing while typing, with a modifier held, or from inside a dialog
 * or popover other than `scope` (the sheet that handles the keys), such as the image lightbox.
 */
export function reviewKey(e: KeyLike, scope?: unknown): ReviewKeyAction | null {
  if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return null;
  const overlay = overlayOf(e.target);
  if (overlay && overlay !== scope) return null;
  switch (e.key) {
    case "j":
    case "ArrowDown":
      return "next";
    case "k":
    case "ArrowUp":
      return "prev";
    case "a":
      return "approve";
    case "s":
      return "sendBack";
    default:
      return null;
  }
}

/** A and S only act when it is safe: no approving while send-back reasons are open, no sending back mid-change. */
export function keyAllowed(
  action: "approve" | "sendBack",
  state: { sendingBack: boolean; changing: boolean },
): boolean {
  return action === "approve" ? !state.sendingBack : !state.changing;
}
