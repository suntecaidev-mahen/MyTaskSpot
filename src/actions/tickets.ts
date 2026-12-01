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

const priority = z.enum(["P0", "P1", "P2", "P3"], {
  message: "Choose a priority.",
});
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
  /** "first_time" (default) or "recurring" */
  issue_type: z.enum(["first_time", "recurring"]).default("first_time"),
  /** CC watchers: comma/semicolon/newline separated emails */
  cc_emails: z
    .string()
    .default("")
    .transform((s) => [
      ...new Set(
        s
          .split(/[\s,;]+/)
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean),
      ),
    ])
    .pipe(
      z
        .array(z.email("One of the CC addresses isn't a valid email."))
        .max(10, "Up to 10 CC addresses."),
    ),
});

const staffSchema = baseSchema.extend({
  status: status.default("open"),
  assignee_id: optionalId,
  /** raised on behalf of a customer (contacts.id) */
  contact_id: optionalId,
  /** When recurring: an existing issue_series id, "new" to create one, or "none" (flag only). */
  series_choice: z
    .union([z.literal("new"), z.literal("none"), z.guid()])
    .default("new"),
  target_mode: z.enum(["default", "custom"]).default("default"),
  target_at: z.string().optional(),
});

type StaffValues = z.infer<typeof staffSchema>;
type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Turn the Issue type selection into series_id / is_recurring.
 * "Recurring" + "new" creates a recurring issue named after the ticket.
 */
async function resolveIssueType(
  supabase: Supabase,
  v: StaffValues,
  userId: string,
): Promise<
  { series_id: string | null; is_recurring: boolean } | { error: string }
> {
  if (v.issue_type === "first_time") {
    return { series_id: null, is_recurring: false };
  }
  if (v.series_choice === "none") {
    return { series_id: null, is_recurring: true };
  }
  if (v.series_choice !== "new") {
    return { series_id: v.series_choice, is_recurring: true };
  }
  const { data, error } = await supabase
    .from("issue_series")
    .insert({
      title: v.title,
      default_priority: v.priority,
      created_by: userId,
    })
    .select("id")
    .single();
  if (error || !data) return { error: friendlyError(error) };
  return { series_id: data.id, is_recurring: true };
}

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
    contact_id: get("contact_id"),
    issue_type: get("issue_type") || undefined,
    series_choice: get("series_choice") || undefined,
    target_mode: get("target_mode") || undefined,
    target_at: get("target_at"),
    cc_emails: get("cc_emails") ?? "",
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

  const supabase = await createClient();
  let insert: TicketInsert;
  if (staff) {
    const parsed = staffSchema.safeParse(raw);
    if (!parsed.success)
      return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
    const v = parsed.data;
    let target: string | undefined;
    if (v.target_mode === "custom") {
      const t = parseCustomTarget(v.target_at);
      if (t.error) return { fieldErrors: { target_at: [t.error] } };
      target = t.iso;
    }
    const issue = await resolveIssueType(supabase, v, user.id);
    if ("error" in issue) return { error: issue.error };
    insert = {
      title: v.title,
      description: v.description,
      priority: v.priority,
      status: v.status,
      assignee_id: v.assignee_id,
      ...issue,
      cc_emails: v.cc_emails,
      // On behalf of a customer: the customer is the client (gets the emails)
      ...(v.contact_id ? { contact_id: v.contact_id, reporter_id: null } : { reporter_id: user.id }),
      ...(target ? { target_at: target } : {}),
    };
  } else {
    const parsed = baseSchema.safeParse(raw);
    if (!parsed.success)
      return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
    const { issue_type, ...rest } = parsed.data;
    // Requesters can flag "recurring"; staff link it to the right issue later.
    insert = {
      ...rest,
      is_recurring: issue_type === "recurring",
      reporter_id: user.id,
    };
  }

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
    const issue = await resolveIssueType(supabase, v, user.id);
    if ("error" in issue) return { error: issue.error };
    update = {
      title: v.title,
      description: v.description,
      priority: v.priority,
      status: v.status,
      assignee_id: v.assignee_id,
      ...issue,
      cc_emails: v.cc_emails,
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
      .pick({ title: true, description: true, cc_emails: true })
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

/** SLA "Initial resolution": staff mark that a workaround has been provided. */
export async function markWorkaround(ticketId: string): Promise<ActionState> {
  const user = await requireUser();
  if (!isStaff(user.role))
    return { error: "You don't have permission to do that." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .update({ workaround_at: new Date().toISOString() })
    .eq("id", ticketId)
    .is("workaround_at", null)
    .select("id");
  if (error) return { error: friendlyError(error) };
  if (!data?.length) return { error: "Already marked." };
  revalidatePath("/tickets", "layout");
  revalidatePath("/dashboard");
  return { success: "Workaround recorded." };
}

const escalateSchema = z.object({
  ticketId: z.guid(),
  level: z.enum(["L1", "L2", "L3"]),
  note: z
    .string()
    .trim()
    .min(5, "Add a handover note so the next team has all the information.")
    .max(10000, "The handover note is too long (max 10,000 characters)."),
  /** "" = round-robin within the receiving team */
  assigneeId: z.union([z.literal(""), z.guid()]),
});

/** Move a ticket to another support level (L1/L2/L3) with a handover note. */
export async function escalateTicket(input: {
  ticketId: string;
  level: string;
  note: string;
  assigneeId: string;
}): Promise<ActionState> {
  const user = await requireUser();
  if (!isStaff(user.role))
    return { error: "Only Customer Service and Admins can escalate tickets." };
  const parsed = escalateSchema.safeParse(input);
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Invalid value." };

  const { ticketId, level, note, assigneeId } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("escalate_ticket", {
    p_ticket_id: ticketId,
    p_level: level,
    p_note: note,
    p_assignee_id: assigneeId || null,
  });
  if (error) return { error: friendlyError(error) };

  revalidatePath("/tickets", "layout");
  revalidatePath("/board");
  revalidatePath("/dashboard");
  return {
    success: data
      ? `Moved to ${level} and assigned.`
      : `Moved to ${level}. Nobody in that team is available, so it is unassigned for now.`,
  };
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
