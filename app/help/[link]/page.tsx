import { NoTicket, TicketView } from "@/components/help/ticket-view";
import { uuid } from "@/lib/core/validation";
import { helpTicket } from "@/lib/help/server";

export default async function HelpTicketPage({ params, searchParams }: PageProps<"/help/[link]">) {
  const link = uuid.safeParse((await params).link);
  const ticket = link.success ? await helpTicket(link.data) : null;
  if (!link.success || !ticket) return <NoTicket />;
  return <TicketView link={link.data} ticket={ticket} photoLost={(await searchParams).photo === "lost"} />;
}
