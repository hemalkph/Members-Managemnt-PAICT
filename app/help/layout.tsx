import type { Metadata } from "next";
import { cookies } from "next/headers";
import { HelpFrame } from "@/components/help/frame";
import { studentUrl } from "@/lib/help/address";
import { LANG_COOKIE } from "@/lib/help/words";

/** Everything the app says about itself in the head of a page is replaced, so nothing here names the team's app. */
export function generateMetadata(): Metadata {
  const url = studentUrl();
  const title = "PA ICT student help";
  const description = "Report a problem with a tute, parcel, payment, LMS or paper and get your ticket number.";
  return {
    metadataBase: url ? new URL(url) : null,
    title: { absolute: title },
    description,
    applicationName: "PA ICT",
    appleWebApp: { capable: false, title: "PA ICT" },
    manifest: null,
    robots: { index: false, follow: false },
    openGraph: { title, description, siteName: "PA ICT" },
    // The secret link is in the address, so other sites are never told it.
    referrer: "no-referrer",
  };
}

/** The students' pages: no login, no app around them, on their own address (lib/help/address.ts). */
export default async function HelpLayout({ children }: LayoutProps<"/help">) {
  const lang = (await cookies()).get(LANG_COOKIE)?.value === "en" ? "en" : "si";
  return <HelpFrame first={lang}>{children}</HelpFrame>;
}
