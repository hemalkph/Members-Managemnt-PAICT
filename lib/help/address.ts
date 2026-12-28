import { NextResponse, type NextRequest } from "next/server";

// Students get an address of their own. It opens the help pages and nothing else, and the help pages open nowhere
// else, so a student who cuts the link down to its start finds the form again and never the team's address.

const hostOf = (value: string | undefined) => value?.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "") || null;

/** The students' address from the server's settings, or null while there is none. */
export function studentHost(): string | null {
  const host = hostOf(process.env.STUDENT_HOST);
  // The team's own address here by mistake would lock everybody out.
  return host === hostOf(process.env.NEXT_PUBLIC_SITE_URL) ? null : host;
}

/** "https://that-address", for the messages to students. */
export function studentUrl(): string | null {
  const host = studentHost();
  return host && `${/^[\w.-]*localhost(:\d+)?$/.test(host) ? "http" : "https"}://${host}`;
}

const LINK = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const TICKET = new RegExp(`^/${LINK}$`);
const SEND = new RegExp(`^/api/help(/${LINK})?$`);
const FILES = ["/logo.png", "/favicon.ico", "/icon.png", "/apple-icon.png", "/apple-touch-icon.png"];

/** Says nothing about what else is here. */
const nothingHere = () =>
  new NextResponse(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>Page not found</title>' +
      '<body style="font:16px/1.6 system-ui;margin:20vh auto 0;max-width:22rem;padding:0 16px"><p lang="si">මේ පිටුව නැහැ. <a href="/">මුල් පිටුවට යන්න</a></p><p>Page not found. <a href="/">Go to the first page</a></p>',
    { status: 404, headers: { "content-type": "text/html; charset=utf-8" } },
  );

/** The answer for a student page or the students' address, or null when it is the team's own business. */
export function studentAnswer(request: NextRequest): NextResponse | null {
  const { pathname } = request.nextUrl;
  const host = studentHost();
  if (!host || request.headers.get("host")?.toLowerCase() !== host)
    return /^\/(api\/)?help(\/|$)/.test(pathname) ? nothingHere() : null;

  if (request.method === "GET" || request.method === "HEAD") {
    if (FILES.includes(pathname)) return NextResponse.next();
    if (pathname === "/" || TICKET.test(pathname)) {
      const page = request.nextUrl.clone();
      page.pathname = pathname === "/" ? "/help" : `/help${pathname}`;
      return NextResponse.rewrite(page);
    }
  }
  // A page's own actions can be called from any page, so none of them may arrive here.
  if (request.method === "POST" && SEND.test(pathname) && !request.headers.has("next-action")) return NextResponse.next();
  return nothingHere();
}
