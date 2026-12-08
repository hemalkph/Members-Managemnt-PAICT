export type ReviewKeyAction = "next" | "prev" | "approve" | "sendBack";

type KeyLike = { key: string; target: EventTarget | null; metaKey: boolean; ctrlKey: boolean; altKey: boolean };

const typing = (t: EventTarget | null) => {
  const el = t as { tagName?: string; isContentEditable?: boolean } | null;
  return !!el && (el.isContentEditable === true || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName ?? ""));
};

/** What a key does in Work review; nothing while typing or with a modifier held. */
export function reviewKey(e: KeyLike): ReviewKeyAction | null {
  if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return null;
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
