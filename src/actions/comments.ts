"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isStaff, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/utils";
import type { ActionState } from "./types";

const bodySchema = z
  .string()
  .trim()
  .min(1, "Write something first.")
  .max(20000, "Comment is too long (max 20,000 characters).");

export async function addComment(
  ticketId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const parsed = bodySchema.safeParse(formData.get("body"));
  if (!parsed.success)
    return { fieldErrors: { body: [parsed.error.issues[0].message] } };

  const visibility =
    isStaff(user.role) && formData.get("visibility") === "internal"
      ? "internal"
      : "public";

  const supabase = await createClient();
  const { error } = await supabase.from("ticket_comments").insert({
    ticket_id: ticketId,
    author_id: user.id,
    visibility,
    body: parsed.data,
  });
  if (error) return { error: friendlyError(error) };

  revalidatePath("/tickets", "layout");
  revalidatePath("/chats");
  return {
    success:
      visibility === "internal" ? "Internal note added." : "Reply posted.",
  };
}

export async function editComment(
  commentId: string,
  formData: FormData,
): Promise<ActionState> {
  await requireUser();
  const parsed = bodySchema.safeParse(formData.get("body"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ticket_comments")
    .update({ body: parsed.data })
    .eq("id", commentId)
    .select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "You can only edit your own comments." };

  revalidatePath("/tickets", "layout");
  return { success: "Comment updated." };
}

export async function deleteComment(commentId: string): Promise<ActionState> {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ticket_comments")
    .delete()
    .eq("id", commentId)
    .select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "You can only delete your own comments." };

  revalidatePath("/tickets", "layout");
  return { success: "Comment deleted." };
}
