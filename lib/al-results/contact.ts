import { formatPhoneDisplay, normalizeWaPhone } from "@/lib/fees/phone";
import { alWhatsAppUrl } from "@/lib/al-results/types";

export type AlContact = { mobile: string; whatsapp: string };
export type AlContactLink = { href: string; text: string };

/** Call and WhatsApp links. Each number stands in for the other when only one was given. */
export function contactLinks({ mobile, whatsapp }: AlContact): { call: AlContactLink | null; whatsapp: AlContactLink | null } {
  const phone = normalizeWaPhone(mobile);
  const wa = normalizeWaPhone(whatsapp);
  const call = phone ?? wa;
  // A number we can't read as a normal one can still be dialled as typed, but WhatsApp needs a full one.
  const typed = mobile.replace(/\D/g, "");
  const chat = wa ?? phone;
  return {
    call: call ? { href: `tel:+${call}`, text: formatPhoneDisplay(call) } : typed ? { href: `tel:${typed}`, text: mobile } : null,
    whatsapp: chat ? { href: alWhatsAppUrl(chat, ""), text: formatPhoneDisplay(chat) } : null,
  };
}
