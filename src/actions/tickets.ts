"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isStaff, requireAdmin, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/utils";
import type { Database, TicketInsert } from "@/types/database";

type TicketUpdate = Database["public"]["Tables"]["tickets"]["Update"];
import type { ActionState } from "./types";

const priority = z.enum(["P0", "P1", "P2"], { message: "Choose a priority." });
const status = z.enum(["open", "in_progress", "on_hold", "resolved", "closed"]);
const optionalId = z
  .union([z.literal(""), z.guid()])
  .optional()
  .transform((v) => v || null);

const baseSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Enter a title.")
    .max(200, "Keep the title under 200 characters."),
  description: z.string().max(50000, "Description is too long.").default(""),
  priority,
});

const staffSchema = baseSchema.extend({
  status: status.default("open"),
  assignee_id: optionalId,
  series_id: optionalId,
  target_mode: z.enum(["default", "custom"]).default("default"),
  target_at: z.string().optional(),
});

function readForm(formData: FormData) {
  const get = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" ? v : undefined;
  };
  return {
    title: get("title"),
    description: get("description") ?? "",
    priority: get("priority"),
    status: get("status") || undefined,
    assignee_id: get("assignee_id"),
    series_id: get("series_id"),
    target_mode: get("target_mode") || undefined,
    target_at: get("target_at"),
  };
}

/** Validate custom target (ISO string from the browser). */
function parseCustomTarget(value: string | undefined): {
  iso?: string;
  error?: string;
} {
  if (!value) return { error: "Choose a target date and time." };
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return { error: "Invalid date." };
  return { iso: d.toISOString() };
}

export async function createTicket(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const staff = isStaff(user.role);
  const raw = readForm(formData);

  let insert: TicketInsert;
  if (staff) {
    const parsed = staffSchema.safeParse(raw);
    if (!parsed.success)
      return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
    const v = parsed.data;
    insert = {
      title: v.title,
      description: v.description,
      priority: v.priority,
      status: v.status,
      assignee_id: v.assignee_id,
      series_id: v.series_id,
      reporter_id: user.id,
    };
    if (v.target_mode === "custom") {
      const t = parseCustomTarget(v.target_at);
      if (t.error) return { fieldErrors: { target_at: [t.error] } };
      insert.target_at = t.iso;
    }
  } else {
    const parsed = baseSchema.safeParse(raw);
    if (!parsed.success)
      return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
    insert = { ...parsed.data, reporter_id: user.id };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .insert(insert)
    .select("ticket_key")
    .single();
  if (error || !data) return { error: friendlyError(error) };

  revalidatePath("/tickets");
  revalidatePath("/dashboard");
  redirect(`/tickets/${data.ticket_key}?created=1`);
}

export async function updateTicket(
  ticketId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const staff = isStaff(user.role);
  const raw = readForm(formData);
  const supabase = await createClient();

  const { data: current } = await supabase
    .from("tickets")
    .select("ticket_key, target_overridden, target_at")
    .eq("id", ticketId)
    .maybeSingle();
  if (!current) return { error: "Ticket not found." };

  let update: TicketUpdate;
  if (staff) {
    const parsed = staffSchema.safeParse(raw);
    if (!parsed.success)
      return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
    const v = parsed.data;
    update = {
      title: v.title,
      description: v.description,
      priority: v.priority,
      status: v.status,
      assignee_id: v.assignee_id,
      series_id: v.series_id,
    };
    if (v.target_mode === "custom") {
      const t = parseCustomTarget(v.target_at);
      if (t.error) return { fieldErrors: { target_at: [t.error] } };
      // Only send when it actually changed (otherwise it would mark the target as overridden).
      if (Date.parse(t.iso!) !== Date.parse(current.target_at))
        update.target_at = t.iso;
    } else if (current.target_overridden) {
      update.target_at = null; // reset to the priority default
    }
  } else {
    const parsed = baseSchema
      .pick({ title: true, description: true })
      .safeParse(raw);
    if (!parsed.success)
      return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
    update = parsed.data;
  }

  const { error } = await supabase
    .from("tickets")
    .update(update)
    .eq("id", ticketId);
  if (error) return { error: friendlyError(error) };

  revalidatePath("/tickets");
  revalidatePath("/dashboard");
  redirect(`/tickets/${current.ticket_key}?saved=1`);
}

const quickSchema = z.discriminatedUnion("field", [
  z.object({ field: z.literal("status"), value: status }),
  z.object({ field: z.literal("priority"), value: priority }),
  z.object({
    field: z.literal("assignee_id"),
    value: z.union([z.literal(""), z.guid()]).transform((v) => v || null),
  }),
]);

/** One-field change from the ticket detail sidebar (staff only). */
export async function quickUpdateTicket(
  ticketId: string,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  if (!isStaff(user.role))
    return { error: "You don't have permission to do that." };

  const parsed = quickSchema.safeParse({
    field: formData.get("field"),
    value: formData.get("value"),
  });
  if (!parsed.success) return { error: "Invalid value." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("tickets")
    .update(
      parsed.data.field === "status"
        ? { status: parsed.data.value }
        : parsed.data.field === "priority"
          ? { priority: parsed.data.value }
          : { assignee_id: parsed.data.value },
    )
    .eq("id", ticketId);
  if (error) return { error: friendlyError(error) };

  revalidatePath("/tickets", "layout");
  revalidatePath("/dashboard");
  return { success: "Saved." };
}

export async function deleteTicket(ticketId: string): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .delete()
    .eq("id", ticketId)
    .select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "Ticket not found or already deleted." };

  revalidatePath("/tickets");
  revalidatePath("/dashboard");
  redirect("/tickets?deleted=1");
}
