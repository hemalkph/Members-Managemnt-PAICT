import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LabelStudioPage } from "@/components/post/studio";
import { requirePostAccess } from "@/lib/auth";
import { getPostLabelLayouts } from "@/lib/post/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Label studio" };

/** Labels straight from lists, with no round and no Tute stock behind them. */
export default async function Page({ searchParams }: PageProps<"/admin/post/studio">) {
  const { post } = await requirePostAccess();
  if (post !== "edit") redirect("/admin/post");
  const { set } = await searchParams;
  const layouts = await getPostLabelLayouts(await createClient());
  return <LabelStudioPage set={typeof set === "string" ? set : null} layouts={layouts} />;
}
