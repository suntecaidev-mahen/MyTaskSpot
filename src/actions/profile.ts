"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/utils";
import type { ActionState } from "./types";

const nameSchema = z
  .string()
  .trim()
  .min(1, "Enter your name.")
  .max(100, "Name is too long.");

/** Profile picture choice: initials / man / woman (the user picks it themselves). */
export async function updateMyAvatar(avatar: string): Promise<ActionState> {
  const user = await requireUser();
  const parsed = z.enum(["initials", "man", "woman"]).safeParse(avatar);
  if (!parsed.success) return { error: "Choose a picture." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ avatar: parsed.data })
    .eq("id", user.id);
  if (error) {
    if (/avatar/i.test(error.message))
      return {
        error:
          "Profile pictures need the database update 013_avatar.sql. Ask your admin to run it.",
      };
    return { error: friendlyError(error) };
  }
  revalidatePath("/", "layout");
  return { success: "Picture updated." };
}

export async function updateMyName(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const parsed = nameSchema.safeParse(formData.get("full_name"));
  if (!parsed.success) {
    return { fieldErrors: { full_name: [parsed.error.issues[0].message] } };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data })
    .eq("id", user.id);
  if (error) return { error: friendlyError(error) };

  revalidatePath("/", "layout");
  return { success: "Name updated." };
}
