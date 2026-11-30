"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/utils";
import type { ActionState } from "./types";

const priority = z.enum(["P0", "P1", "P2", "P3"]);
const optionalId = z
  .union([z.literal(""), z.guid()])
  .optional()
  .transform((v) => v || null);

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : undefined;
};

function revalidateRecurring() {
  revalidatePath("/recurring", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/tickets", "layout");
}

// ---------------------------------------------------------------------------
// Issue series
// ---------------------------------------------------------------------------
const seriesSchema = z.object({
  title: z.string().trim().min(1, "Enter a name for this issue.").max(200),
  description: z.string().max(5000).default(""),
  default_priority: priority.default("P1"),
  is_active: z.boolean().default(true),
});

function readSeries(fd: FormData) {
  return {
    title: str(fd, "title"),
    description: str(fd, "description") ?? "",
    default_priority: str(fd, "default_priority") || undefined,
    is_active:
      fd.get("is_active") !== null ? fd.get("is_active") === "on" : true,
  };
}

export async function createSeries(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireStaff();
  const parsed = seriesSchema.safeParse(readSeries(formData));
  if (!parsed.success)
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("issue_series")
    .insert({ ...parsed.data, created_by: user.id })
    .select("id")
    .single();
  if (error || !data) return { error: friendlyError(error) };

  revalidateRecurring();
  redirect(`/recurring/${data.id}?created=1`);
}

export async function updateSeries(
  seriesId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireStaff();
  const raw = readSeries(formData);
  raw.is_active = formData.get("is_active") === "on";
  const parsed = seriesSchema.safeParse(raw);
  if (!parsed.success)
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const supabase = await createClient();
  const { error } = await supabase
    .from("issue_series")
    .update(parsed.data)
    .eq("id", seriesId);
  if (error) return { error: friendlyError(error) };

  revalidateRecurring();
  return { success: "Saved." };
}

export async function deleteSeries(seriesId: string): Promise<ActionState> {
  await requireAdmin();
  const supabase = await createClient();
  // Tickets keep existing (series_id is set to NULL); scheduled tasks for it are removed.
  const { error } = await supabase
    .from("issue_series")
    .delete()
    .eq("id", seriesId);
  if (error) return { error: friendlyError(error) };
  revalidateRecurring();
  redirect("/recurring?deleted=1");
}

/** Start a recurring issue from an existing ticket and link the ticket as occurrence #1. */
export async function markTicketRecurring(
  ticketId: string,
): Promise<ActionState> {
  const user = await requireStaff();
  const supabase = await createClient();
  const { data: ticket } = await supabase
    .from("tickets")
    .select("id, title, priority, ticket_key, series_id")
    .eq("id", ticketId)
    .maybeSingle();
  if (!ticket) return { error: "Ticket not found." };
  if (ticket.series_id)
    return { error: "This ticket is already linked to a recurring issue." };

  const { data: series, error } = await supabase
    .from("issue_series")
    .insert({
      title: ticket.title,
      default_priority: ticket.priority,
      created_by: user.id,
    })
    .select("id")
    .single();
  if (error || !series) return { error: friendlyError(error) };

  const { error: linkError } = await supabase
    .from("tickets")
    .update({ series_id: series.id })
    .eq("id", ticketId);
  if (linkError) return { error: friendlyError(linkError) };

  revalidateRecurring();
  redirect(`/recurring/${series.id}?created=1`);
}

// ---------------------------------------------------------------------------
// Scheduled tasks (recurring templates)
// ---------------------------------------------------------------------------
const templateSchema = z
  .object({
    title: z.string().trim().min(1, "Enter a title.").max(200),
    description: z.string().max(50000).default(""),
    priority,
    assignee_id: optionalId,
    series_id: optionalId,
    frequency: z.enum(["daily", "weekly", "monthly"]),
    interval_count: z.coerce
      .number()
      .int()
      .min(1, "At least 1.")
      .max(365, "At most 365."),
    weekday: z.coerce.number().int().min(0).max(6).optional(),
    day_of_month: z.coerce
      .number()
      .int()
      .min(1, "1–31")
      .max(31, "1–31")
      .optional(),
    time_of_day: z.string().regex(/^\d{2}:\d{2}$/, "Choose a time."),
    timezone: z.string().min(1).max(64),
    is_active: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.frequency === "weekly" && v.weekday === undefined)
      ctx.addIssue({
        code: "custom",
        path: ["weekday"],
        message: "Choose a day of the week.",
      });
    if (v.frequency === "monthly" && v.day_of_month === undefined)
      ctx.addIssue({
        code: "custom",
        path: ["day_of_month"],
        message: "Choose a day of the month.",
      });
    try {
      new Intl.DateTimeFormat("en", { timeZone: v.timezone });
    } catch {
      ctx.addIssue({
        code: "custom",
        path: ["timezone"],
        message: "Unknown time zone.",
      });
    }
  });

function readTemplate(fd: FormData) {
  return {
    title: str(fd, "title"),
    description: str(fd, "description") ?? "",
    priority: str(fd, "priority"),
    assignee_id: str(fd, "assignee_id"),
    series_id: str(fd, "series_id"),
    frequency: str(fd, "frequency"),
    interval_count: str(fd, "interval_count") || "1",
    weekday: str(fd, "weekday") || undefined,
    day_of_month: str(fd, "day_of_month") || undefined,
    time_of_day: str(fd, "time_of_day"),
    timezone: str(fd, "timezone"),
    is_active: fd.get("is_active") === "on",
  };
}

export async function saveTemplate(
  templateId: string | null,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireStaff();
  const parsed = templateSchema.safeParse(readTemplate(formData));
  if (!parsed.success)
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  const v = parsed.data;
  const supabase = await createClient();

  // No series chosen: create one named after the task, so occurrences are grouped.
  let seriesId = v.series_id;
  if (!seriesId) {
    const { data: series, error } = await supabase
      .from("issue_series")
      .insert({
        title: v.title,
        description: v.description.slice(0, 5000),
        default_priority: v.priority,
        created_by: user.id,
      })
      .select("id")
      .single();
    if (error || !series) return { error: friendlyError(error) };
    seriesId = series.id;
  }

  const row = {
    title: v.title,
    description: v.description,
    priority: v.priority,
    assignee_id: v.assignee_id,
    series_id: seriesId,
    frequency: v.frequency,
    interval_count: v.interval_count,
    weekday: v.frequency === "weekly" ? (v.weekday ?? null) : null,
    day_of_month: v.frequency === "monthly" ? (v.day_of_month ?? null) : null,
    time_of_day: v.time_of_day,
    timezone: v.timezone,
    is_active: v.is_active,
  };

  const { error } = templateId
    ? await supabase
        .from("recurring_templates")
        .update(row)
        .eq("id", templateId)
    : await supabase
        .from("recurring_templates")
        .insert({ ...row, created_by: user.id });
  if (error) return { error: friendlyError(error) };

  revalidateRecurring();
  redirect(`/recurring/${seriesId}?${templateId ? "saved" : "scheduled"}=1`);
}

export async function deleteTemplate(templateId: string): Promise<ActionState> {
  await requireStaff();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recurring_templates")
    .delete()
    .eq("id", templateId)
    .select("series_id");
  if (error) return { error: friendlyError(error) };
  revalidateRecurring();
  redirect(data?.[0] ? `/recurring/${data[0].series_id}` : "/recurring");
}

export async function setTemplateActive(
  templateId: string,
  active: boolean,
): Promise<ActionState> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase
    .from("recurring_templates")
    .update({ is_active: active })
    .eq("id", templateId);
  if (error) return { error: friendlyError(error) };
  revalidateRecurring();
  return { success: active ? "Schedule resumed." : "Schedule paused." };
}

/** Create this task's ticket right now (doesn't change the schedule). */
export async function runTemplateNow(templateId: string): Promise<ActionState> {
  const user = await requireStaff();
  const supabase = await createClient();
  const { data: t } = await supabase
    .from("recurring_templates")
    .select("*")
    .eq("id", templateId)
    .maybeSingle();
  if (!t) return { error: "Scheduled task not found." };

  const { data, error } = await supabase
    .from("tickets")
    .insert({
      title: t.title,
      description: t.description,
      priority: t.priority,
      assignee_id: t.assignee_id,
      series_id: t.series_id,
      template_id: t.id,
      source: "recurring",
      reporter_id: user.id,
    })
    .select("ticket_key")
    .single();
  if (error || !data) return { error: friendlyError(error) };

  revalidateRecurring();
  redirect(`/tickets/${data.ticket_key}?created=1`);
}
