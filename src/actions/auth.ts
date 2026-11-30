"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/utils";
import type { ActionState } from "./types";

const emailSchema = z
  .email("Enter a valid email address.")
  .trim()
  .toLowerCase();

const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password."),
});

export async function signIn(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    if (error?.code === "email_not_confirmed") {
      return {
        error: "Please confirm your email address first (check your inbox).",
      };
    }
    if (error?.code === "user_banned") {
      return {
        error:
          "Your account has been deactivated. Please contact an administrator.",
      };
    }
    return { error: "Incorrect email or password." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_active")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile?.is_active) {
    await supabase.auth.signOut();
    return {
      error:
        "Your account has been deactivated. Please contact an administrator.",
    };
  }

  redirect(safeNextPath(String(formData.get("next") ?? "")));
}

export async function requestPasswordReset(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) {
    return { fieldErrors: { email: [parsed.error.issues[0].message] } };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${publicEnv.appUrl}/auth/confirm?next=/set-password`,
  });

  if (error?.status === 429) {
    return { error: "Too many requests. Please wait a minute and try again." };
  }

  // Same message whether or not the account exists (don't reveal accounts).
  return {
    success:
      "If an account exists for that email, we've sent a link to reset your password.",
  };
}

const setPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Use at least 8 characters.")
      .max(72, "Use at most 72 characters."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Passwords don't match.",
    path: ["confirm"],
  });

export async function setPassword(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = setPasswordSchema.safeParse({
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) {
    return {
      error: "Your link has expired. Request a new one from the sign-in page.",
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (error) {
    if (error.code === "same_password") {
      return {
        fieldErrors: {
          password: ["Choose a different password from your current one."],
        },
      };
    }
    if (error.code === "weak_password") {
      return { fieldErrors: { password: [error.message] } };
    }
    return { error: error.message };
  }

  const next = safeNextPath(String(formData.get("next") ?? ""));
  if (formData.get("mode") === "change") {
    return { success: "Password updated." };
  }
  redirect(`${next}${next.includes("?") ? "&" : "?"}welcome=1`);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
