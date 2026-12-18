"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getActionContext, NOT_ALLOWED } from "@/lib/auth";
import { friendlyDbError, type ActionResult } from "@/lib/core/action-result";
import { firstError, uuid } from "@/lib/core/validation";
import { searchGuides, type GuideHit } from "@/lib/guides/search";

const draftSchema = z.object({
  guide_id: uuid.nullable(),
  title: z.string().trim().min(1, "Give the guide a title").max(150, "Keep the title under 150 characters"),
  body: z.string().max(20000, "Keep the guide under 20,000 characters"),
  tags: z.array(z.string().trim().min(1).max(40, "Keep each tag under 40 characters")).max(10, "Up to 10 tags"),
  role_ids: z.array(uuid).max(30),
  links: z
    .array(
      z.object({
        label: z.string().trim().min(1, "Name each link").max(80),
        url: z
          .string()
          .trim()
          .regex(/^https:\/\/\S{3,500}$/, "Links must start with https://"),
      }),
    )
    .max(10, "Up to 10 links"),
});
const guideId = z.object({ guide_id: uuid });

const done = () => {
  revalidatePath("/work/guides");
};

/** Save the draft. The published version stays visible until this one is published. */
export async function saveGuideDraftAction(input: z.input<typeof draftSchema>): Promise<ActionResult<{ id: string }>> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const { data, error } = await ctx.supabase.rpc("save_guide_draft", {
    p_guide: v.guide_id,
    p_title: v.title,
    p_body: v.body,
    p_tags: [...new Set(v.tags)],
    p_roles: [...new Set(v.role_ids)],
    p_links: v.links,
  });
  if (error || !data) return { ok: false, error: friendlyDbError(error) };
  done();
  return { ok: true, message: "Draft saved", data: { id: data } };
}

async function run(
  fn: "publish_guide" | "archive_guide" | "discard_guide_draft",
  input: { guide_id: string },
  message: string,
): Promise<ActionResult> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = guideId.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Guide not found." };
  const { error } = await ctx.supabase.rpc(fn, { p_guide: parsed.data.guide_id });
  if (error) return { ok: false, error: friendlyDbError(error) };
  done();
  return { ok: true, message };
}

export async function publishGuideAction(input: { guide_id: string }) {
  return run("publish_guide", input, "Published");
}
export async function archiveGuideAction(input: { guide_id: string }) {
  return run("archive_guide", input, "Archived");
}
export async function discardGuideDraftAction(input: { guide_id: string }) {
  return run("discard_guide_draft", input, "Draft thrown away");
}

/** Search from the command menu, or guides for a task's role. Only what the caller may read. */
export async function searchGuidesAction(input: {
  text: string;
  role_id?: string | null;
}): Promise<ActionResult<GuideHit[]>> {
  const ctx = await getActionContext();
  if (!ctx) return { ok: false, error: NOT_ALLOWED };
  const parsed = z.object({ text: z.string().max(100), role_id: uuid.nullish() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid search." };
  try {
    return { ok: true, data: await searchGuides(ctx.supabase, parsed.data.text, parsed.data.role_id ?? undefined, 8) };
  } catch {
    return { ok: false, error: "Could not search the guides." };
  }
}
