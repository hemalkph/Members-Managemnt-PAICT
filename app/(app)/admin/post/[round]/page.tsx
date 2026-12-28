import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RoundSheet } from "@/components/post/round-sheet";
import { requirePostAccess } from "@/lib/auth";
import { uuid } from "@/lib/core/validation";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Speed Post" };

export default async function PostRoundPage({ params, searchParams }: PageProps<"/admin/post/[round]">) {
  await requirePostAccess();
  const { round: id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const parcel = uuid.safeParse((await searchParams).parcel);
  return <RoundSheet supabase={await createClient()} id={id} parcel={parcel.data} />;
}
