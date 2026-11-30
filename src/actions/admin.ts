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

export async function setUserTeam(
  id: string,
  level: string,
): Promise<ActionState> {
  await requireAdmin();
  const parsed = z.enum(["L1", "L2", "L3"]).safeParse(level);
  if (!parsed.success || !userId.safeParse(id).success)
    return { error: "Invalid value." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ support_level: parsed.data })
    .eq("id", id);
  if (error) return { error: friendlyError(error) };
  revalidateUsers();
  return { success: `Team set to ${parsed.data}.` };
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
// Settings (SLA per priority + general)
// ---------------------------------------------------------------------------
const PRIORITY_KEYS = ["P0", "P1", "P2", "P3"] as const;
const MILESTONES = ["response", "initial", "final"] as const;
const MILESTONE_LABEL = {
  response: "Response",
  initial: "Initial resolution",
  final: "Final resolution",
} as const;

const list = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

const timeRe = /^\d{2}:\d{2}(:\d{2})?$/;

const generalSchema = z.object({
  due_soon_percent: z.coerce
    .number()
    .int()
    .min(5, "Between 5 and 90.")
    .max(90, "Between 5 and 90."),
  email_default_priority: z.enum(PRIORITY_KEYS),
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
  sla_timezone: z.string().min(1).max(64),
});

const minutesOf = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

export async function saveSettings(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const me = await requireAdmin();
  const fieldErrors: Record<string, string[]> = {};
  const err = (k: string, m: string) => (fieldErrors[k] = [m]);

  // --- SLA per priority -----------------------------------------------------
  const sla = PRIORITY_KEYS.map((p) => {
    const is24x7 = formData.get(`${p}_24x7`) === "on";
    const start = String(formData.get(`${p}_start`) ?? "08:30");
    const end = String(formData.get(`${p}_end`) ?? "17:30");
    const days = formData
      .getAll(`${p}_days`)
      .map(Number)
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);

    if (!is24x7) {
      if (!timeRe.test(start) || !timeRe.test(end))
        err(`${p}_hours`, "Enter start and end times.");
      else if (minutesOf(end) <= minutesOf(start))
        err(`${p}_hours`, "End time must be after start time.");
      if (days.length === 0) err(`${p}_hours`, "Choose at least one day.");
    }
    const dayMinutes = is24x7
      ? 1440
      : Math.max(1, minutesOf(end) - minutesOf(start));

    const minutes = {} as Record<(typeof MILESTONES)[number], number>;
    for (const m of MILESTONES) {
      const value = Number(formData.get(`${p}_${m}_value`));
      const unit = formData.get(`${p}_${m}_unit`) === "days" ? "days" : "hours";
      if (!Number.isFinite(value) || value <= 0) {
        err(`${p}_${m}`, `${MILESTONE_LABEL[m]}: enter a number above 0.`);
        continue;
      }
      minutes[m] = Math.round(
        unit === "days" ? value * dayMinutes : value * 60,
      );
      if (minutes[m] > 525600)
        err(`${p}_${m}`, `${MILESTONE_LABEL[m]}: too long (max 1 year).`);
    }
    if (minutes.response > minutes.initial || minutes.initial > minutes.final) {
      err(
        `${p}_final`,
        "Durations should increase: Response ≤ Initial ≤ Final resolution.",
      );
    }
    return {
      priority: p,
      response_minutes: minutes.response,
      initial_minutes: minutes.initial,
      final_minutes: minutes.final,
      target_hours: Math.min(
        8760,
        Math.round((minutes.final / 60) * 100) / 100,
      ),
      support_24x7: is24x7,
      support_days: is24x7 ? [0, 1, 2, 3, 4, 5, 6] : days,
      support_start: is24x7 ? "00:00" : start,
      support_end: is24x7 ? "23:59" : end,
    };
  });

  // --- General --------------------------------------------------------------
  const parsed = generalSchema.safeParse({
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
    sla_timezone: formData.get("sla_timezone"),
  });
  if (!parsed.success) {
    Object.assign(
      fieldErrors,
      z.flattenError(parsed.error).fieldErrors as Record<string, string[]>,
    );
  } else {
    try {
      new Intl.DateTimeFormat("en", { timeZone: parsed.data.sla_timezone });
    } catch {
      err("sla_timezone", "Unknown time zone (e.g. Asia/Singapore).");
    }
  }
  if (Object.keys(fieldErrors).length || !parsed.success) {
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }
  const v = parsed.data;
  const supabase = await createClient();

  for (const row of sla) {
    const { priority, ...values } = row;
    const { error } = await supabase
      .from("priority_settings")
      .update({ ...values, updated_by: me.id })
      .eq("priority", priority);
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
      sla_timezone: v.sla_timezone,
      updated_by: me.id,
    })
    .eq("id", true);
  if (error) return { error: friendlyError(error) };

  revalidatePath("/", "layout");
  return {
    success:
      "Settings saved. New SLA deadlines apply to tickets created from now on.",
  };
}

// ---------------------------------------------------------------------------
// Public holidays (skipped by the support-hours clock)
// ---------------------------------------------------------------------------
export async function addHoliday(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAdmin();
  const parsed = z
    .object({
      holiday_date: z.iso.date("Choose a date."),
      name: z.string().trim().max(100).default(""),
    })
    .safeParse({
      holiday_date: formData.get("holiday_date"),
      name: formData.get("name") ?? "",
    });
  if (!parsed.success)
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const supabase = await createClient();
  const { error } = await supabase
    .from("public_holidays")
    .upsert(parsed.data, { onConflict: "holiday_date" });
  if (error) return { error: friendlyError(error) };
  revalidatePath("/admin/settings");
  return { success: "Holiday saved." };
}

export async function deleteHoliday(date: string): Promise<ActionState> {
  await requireAdmin();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Invalid date." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("public_holidays")
    .delete()
    .eq("holiday_date", date);
  if (error) return { error: friendlyError(error) };
  revalidatePath("/admin/settings");
  return { success: "Holiday removed." };
}
