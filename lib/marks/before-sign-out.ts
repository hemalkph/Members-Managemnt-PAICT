// The Marks desk says here which marks are still on the device, so signing out can send them first.

type Desk = { flush: () => Promise<number>; unsent: () => number };
let desk: Desk | null = null;

export function onSignOut(open: Desk): () => void {
  desk = open;
  return () => {
    if (desk === open) desk = null;
  };
}

export const hasUnsent = () => Boolean(desk?.unsent());

/** Tries to send the marks for up to 3 seconds. Gives how many are still not sent. */
export async function sendBeforeSignOut(limitMs = 3000): Promise<number> {
  const open = desk;
  if (!open || !open.unsent()) return 0;
  await Promise.race([open.flush().catch(() => {}), new Promise((r) => setTimeout(r, limitMs))]);
  return open.unsent();
}

let leaving = false;
/** The person chose to sign out anyway, so the browser need not ask about unsent marks again. */
export const leaveAnyway = () => void (leaving = true);
export const isLeaving = () => leaving;
