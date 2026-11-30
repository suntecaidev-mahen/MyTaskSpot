"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { publicEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/utils";
import { ROLE_LABELS } from "@/lib/labels";
import type { ActionState } from "./types";

const role = z.enum(["admin", "agent", "requester"]);
const userId = z.guid();
/** Effectively permanent ban (100 years) used to block sign-in for deactivated users. */
const BAN_FOREVER = "876000h";

const inviteRedirect = () =>
  `${publicEnv.appUrl}/auth/confirm?next=/set-password`;

function revalidateUsers() {
  revalidatePath("/admin/users");
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// User Master
// ---------------------------------------------------------------------------
const inviteSchema = z.object({
  email: z.email("Enter a valid email address.").trim().toLowerCase(),
  full_name: z.string().trim().min(1, "Enter the person's name.").max(100),
  role,
});

export async function inviteUser(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const me = await requireAdmin();
  const parsed = inviteSchema.safeParse({
    email: formData.get("email"),
    full_name: formData.get("full_name"),
    role: formData.get("role"),
  });
  if (!parsed.success)
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const { email, full_name, role: newRole } = parsed.data;

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("profiles")
    .select("id")
    .ilike("email", email)
    .maybeSingle();
  if (existing)
    return {
      fieldErrors: {
        email: ["Someone with this email already has an account."],
      },
    };

  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name },
    redirectTo: inviteRedirect(),
  });
  if (error || !data.user) {
    if (error?.status === 429)
      return {
        error: "Too many emails sent. Wait a few minutes and try again.",
      };
    return { error: error?.message ?? "Could not send the invite." };
  }

  // The profile row is created by a database trigger; set the role and inviter.
  const { error: profileError } = await admin
    .from("profiles")
    .update({ role: newRole, full_name, invited_by: me.id })
    .eq("id", data.user.id);
  if (profileError)
    return {
      error: `Invite sent, but setting the role failed: ${profileError.message}`,
    };

  revalidateUsers();
  return { success: `Invitation sent to ${email} as ${ROLE_LABELS[newRole]}.` };
}

export async function resendInvite(id: string): Promise<ActionState> {
  await requireAdmin();
  if (!userId.safeParse(id).success) return { error: "Invalid user." };
  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("email, full_name")
    .eq("id", id)
    .maybeSingle();
  if (!profile) return { error: "User not found." };

  const { error } = await admin.auth.admin.inviteUserByEmail(profile.email, {
    data: { full_name: profile.full_name },
    redirectTo: inviteRedirect(),
  });
  if (error) {
    // Already-confirmed users can't be re-invited; send a password reset instead.
    const supabase = await createClient();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(
      profile.email,
      {
        redirectTo: inviteRedirect(),
      },
    );
    if (resetError) return { error: resetError.message };
    return { success: `Password set-up link sent to ${profile.email}.` };
  }
  return { success: `Invitation re-sent to ${profile.email}.` };
}

export async function changeUserRole(
  id: string,
  newRole: string,
): Promise<ActionState> {
  const me = await requireAdmin();
  const parsed = role.safeParse(newRole);
  if (!parsed.success || !userId.safeParse(id).success)
    return { error: "Invalid value." };
  if (id === me.id)
    return { error: "You can't change your own role. Ask another admin." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ role: parsed.data })
    .eq("id", id);
  if (error) return { error: friendlyError(error) };
  revalidateUsers();
  return { success: "Role updated." };
}

export async function setUserActive(
  id: string,
  active: boolean,
): Promise<ActionState> {
  const me = await requireAdmin();
  if (!userId.safeParse(id).success) return { error: "Invalid user." };
  if (id === me.id && !active)
    return { error: "You can't deactivate yourself." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ is_active: active })
    .eq("id", id);
  if (error) return { error: friendlyError(error) };

  // Block (or allow) sign-in at the Auth level too.
  const admin = createAdminClient();
  const { error: banError } = await admin.auth.admin.updateUserById(id, {
    ban_duration: active ? "none" : BAN_FOREVER,
  });
  if (banError)
    return {
      error: `Saved, but updating sign-in access failed: ${banError.message}`,
    };

  if (!active) {
    // Take them out of round-robin and unassign nothing else - tickets stay with them for history.
    await supabase
      .from("profiles")
      .update({ is_available: false })
      .eq("id", id);
  }

  revalidateUsers();
  return {
    success: active
      ? "User reactivated."
      : "User deactivated. They can no longer sign in.",
  };
}

export async function setUserAvailable(
  id: string,
  available: boolean,
): Promise<ActionState> {
  await requireAdmin();
  if (!userId.safeParse(id).success) return { error: "Invalid user." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ is_available: available })
    .eq("id", id);
  if (error) return { error: friendlyError(error) };
  revalidateUsers();
  return { success: available ? "Marked available." : "Marked away." };
}

export async function renameUser(
  id: string,
  name: string,
): Promise<ActionState> {
  await requireAdmin();
  const parsed = z.string().trim().min(1).max(100).safeParse(name);
  if (!parsed.success || !userId.safeParse(id).success)
    return { error: "Enter a name (max 100 characters)." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data })
    .eq("id", id);
  if (error) return { error: friendlyError(error) };
  revalidateUsers();
  return { success: "Name updated." };
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
const hours = z.coerce
  .number({ message: "Enter a number of hours." })
  .min(0.25, "At least 0.25 hours (15 minutes).")
  .max(8760, "At most 8760 hours (1 year).");

const list = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

const settingsSchema = z.object({
  P0: hours,
  P1: hours,
  P2: hours,
  due_soon_percent: z.coerce
    .number()
    .int()
    .min(5, "Between 5 and 90.")
    .max(90, "Between 5 and 90."),
  email_default_priority: z.enum(["P0", "P1", "P2"]),
  urgent_keywords: z.array(z.string().max(60)).max(50),
  blocked_domains: z
    .array(
      z
        .string()
        .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, "Use domains like example.com"),
    )
    .max(200),
  max_tickets_per_sender_per_hour: z.coerce.number().int().min(1).max(1000),
  auto_assign_sources: z.array(z.enum(["web", "email", "recurring"])),
});

export async function saveSettings(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const me = await requireAdmin();
  const parsed = settingsSchema.safeParse({
    P0: formData.get("P0"),
    P1: formData.get("P1"),
    P2: formData.get("P2"),
    due_soon_percent: formData.get("due_soon_percent"),
    email_default_priority: formData.get("email_default_priority"),
    urgent_keywords: list(formData.get("urgent_keywords")),
    blocked_domains: list(formData.get("blocked_domains")).map((d) =>
      d.replace(/^@/, ""),
    ),
    max_tickets_per_sender_per_hour: formData.get(
      "max_tickets_per_sender_per_hour",
    ),
    auto_assign_sources: formData.getAll("auto_assign_sources"),
  });
  if (!parsed.success) {
    const fe = z.flattenError(parsed.error).fieldErrors as Record<
      string,
      string[] | undefined
    >;
    return { error: "Please fix the highlighted fields.", fieldErrors: fe };
  }
  const v = parsed.data;
  const supabase = await createClient();

  for (const p of ["P0", "P1", "P2"] as const) {
    const { error } = await supabase
      .from("priority_settings")
      .update({ target_hours: v[p], updated_by: me.id })
      .eq("priority", p);
    if (error) return { error: friendlyError(error) };
  }

  const { error } = await supabase
    .from("app_settings")
    .update({
      due_soon_ratio: v.due_soon_percent / 100,
      email_default_priority: v.email_default_priority,
      urgent_keywords: [...new Set(v.urgent_keywords)],
      blocked_domains: [...new Set(v.blocked_domains)],
      max_tickets_per_sender_per_hour: v.max_tickets_per_sender_per_hour,
      auto_assign_sources: v.auto_assign_sources,
      updated_by: me.id,
    })
    .eq("id", true);
  if (error) return { error: friendlyError(error) };

  revalidatePath("/", "layout");
  return {
    success:
      "Settings saved. New target times apply to tickets created from now on.",
  };
}
