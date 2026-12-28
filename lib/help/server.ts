import "server-only";

import { createHmac } from "node:crypto";
import type { z } from "zod";
import type { helpReportSchema } from "@/lib/core/validation";
import { PHOTOS, photoPath } from "@/lib/help/photos";
import type { HelpAnswer, HelpStop, HelpTicket } from "@/lib/help/types";
import { createAdminClient, hasServiceRoleKey } from "@/lib/supabase/admin";

// The student pages have no login, so our server asks the database for them, with the service key. That key could
// read everything: keep it to these five calls, and never hand the client to a page.

export async function helpIsOpen(): Promise<boolean> {
  if (!hasServiceRoleKey()) return false;
  const { data } = await createAdminClient().rpc("student_help_open");
  return data === true;
}

export async function helpTicket(link: string): Promise<HelpTicket | null> {
  const { data, error } = await createAdminClient().rpc("student_help_ticket", { p_link: link });
  if (error) throw new Error(error.message);
  return data as HelpTicket | null;
}

/** The same sender gets the same code, and nobody can turn it back into an internet address. */
const scrambled = (address: string) => createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!).update(address).digest("hex").slice(0, 32);

export async function sendReport(report: z.output<typeof helpReportSchema>, photo: Uint8Array | null, address: string): Promise<HelpAnswer> {
  const db = createAdminClient();
  const { data, error } = await db.rpc("student_help_send", {
    p_id: report.id,
    p_sender: scrambled(address),
    p_year: report.year,
    p_name: report.name,
    p_phone: report.phone!,
    p_student_no: report.student_no,
    p_kind: report.kind,
    p_details: report.details,
    p_photo: photo !== null,
    p_other: report.other,
  });
  if (error) return { stop: error.code === "22023" ? "check" : "failed" };
  const saved = data as { ticket: string; link: string } | { have: string } | { stop: HelpStop };
  if (!("link" in saved)) return saved;
  if (!photo) return { ...saved, photo: true };
  const put = await db.storage.from(PHOTOS).upload(photoPath(report.id), photo, { contentType: "image/jpeg", upsert: true });
  return { ...saved, photo: !put.error };
}

/** False when the ticket is not resolved any more, or has its stars already. */
export async function answerTicket(link: string, answer: { stars: number } | { again: string }): Promise<boolean> {
  const db = createAdminClient();
  const { data, error } =
    "stars" in answer
      ? await db.rpc("student_help_rate", { p_link: link, p_stars: answer.stars })
      : await db.rpc("student_help_again", { p_link: link, p_body: answer.again });
  if (error) throw new Error(error.message);
  return data;
}
