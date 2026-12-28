import { useSyncExternalStore } from "react";

// The tickets opened on this phone, so a student who lost the link finds the page again. Only on the phone itself.
type Mine = { ticket: string; link: string };
const KEY = "help_tickets";

const read = () => {
  try {
    return localStorage.getItem(KEY) ?? "[]";
  } catch {
    return "[]";
  }
};
const parse = (text: string): Mine[] => {
  try {
    const list: unknown = JSON.parse(text);
    return Array.isArray(list) ? list.filter((m) => typeof m?.ticket === "string" && /^[0-9a-f-]{36}$/.test(m?.link)) : [];
  } catch {
    return [];
  }
};

export function rememberTicket(mine: Mine) {
  try {
    localStorage.setItem(KEY, JSON.stringify([mine, ...parse(read()).filter((m) => m.link !== mine.link)].slice(0, 8)));
  } catch {
    // Private browsing keeps nothing. The link still works.
  }
}

const never = () => () => {};
export const useMyTickets = (): Mine[] => parse(useSyncExternalStore(never, read, () => "[]"));
