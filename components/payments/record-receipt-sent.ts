/**
 * Tells the server an admin opened WhatsApp with a receipt. `keepalive` lets the request
 * finish even when WhatsApp puts the browser in the background. Never throws.
 */
export async function recordReceiptSent(id: string): Promise<boolean> {
  try {
    const res = await fetch("/api/receipts/sent", {
      method: "POST",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
