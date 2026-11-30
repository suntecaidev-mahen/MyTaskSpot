"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, requireUser } from "@/lib/auth";
import { dispatchPendingEmails } from "@/lib/email/dispatch";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/utils";
import type { ActionState } from "./types";

export async function sendPendingNow(): Promise<ActionState> {
  await requireAdmin();
  try {
    const r = await dispatchPendingEmails();
    revalidatePath("/admin/email");
    if (r.claimed === 0) return { success: "Nothing waiting to be sent." };
    return {
      success: `Sent ${r.sent}${r.retrying ? `, ${r.retrying} will retry` : ""}${r.failed ? `, ${r.failed} failed` : ""}.`,
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Sending failed." };
  }
}

export async function retryEmail(id: string): Promise<ActionState> {
  await requireAdmin();
  if (!z.guid().safeParse(id).success) return { error: "Invalid email." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("email_outbox")
    .update({
      status: "pending",
      attempts: 0,
      next_attempt_at: new Date().toISOString(),
      last_error: null,
    })
    .eq("id", id);
  if (error) return { error: friendlyError(error) };
  revalidatePath("/admin/email");
  return { success: "Queued for retry." };
}

export async function cancelEmail(id: string): Promise<ActionState> {
  await requireAdmin();
  if (!z.guid().safeParse(id).success) return { error: "Invalid email." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("email_outbox")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("status", "pending");
  if (error) return { error: friendlyError(error) };
  revalidatePath("/admin/email");
  return { success: "Cancelled." };
}

export async function setContactBlocked(
  email: string,
  blocked: boolean,
): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contacts")
    .update({ is_blocked: blocked })
    .ilike("email", email)
    .select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "Contact not found." };
  revalidatePath("/admin/email");
  return { success: blocked ? `${email} blocked.` : `${email} unblocked.` };
}

// ---------------------------------------------------------------------------
// Personal preferences (profile page)
// ---------------------------------------------------------------------------
const NOTIFY_KEYS = [
  "ticket_created",
  "assigned",
  "status_changed",
  "resolved",
  "client_reply",
  "due_soon",
  "overdue",
  "escalated",
  "acknowledgement",
  "public_reply",
] as const;

export async function saveMyPreferences(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: current } = await supabase
    .from("profiles")
    .select("notify_prefs")
    .eq("id", user.id)
    .maybeSingle();
  const prefs: Record<string, boolean> = {
    ...((current?.notify_prefs as Record<string, boolean> | null) ?? {}),
  };
  for (const k of NOTIFY_KEYS) {
    if (formData.has(`shown_${k}`))
      prefs[k] = formData.get(`notify_${k}`) === "on";
  }

  const update: {
    notify_prefs: Record<string, boolean>;
    is_available?: boolean;
  } = { notify_prefs: prefs };
  if (user.role === "agent")
    update.is_available = formData.get("is_available") === "on";

  const { error } = await supabase
    .from("profiles")
    .update(update)
    .eq("id", user.id);
  if (error) return { error: friendlyError(error) };
  revalidatePath("/profile");
  return { success: "Preferences saved." };
}
