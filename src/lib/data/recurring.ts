import "server-only";
import { createClient } from "@/lib/supabase/server";
import { TICKET_LIST_COLUMNS, type TicketListItem } from "@/lib/data/tickets";
import type { IssueSeriesRow, RecurringTemplateRow } from "@/types/database";

export type TemplateWithNames = RecurringTemplateRow & {
  assignee_name: string | null;
  series_title: string | null;
};

async function withNames(
  templates: RecurringTemplateRow[],
): Promise<TemplateWithNames[]> {
  if (templates.length === 0) return [];
  const supabase = await createClient();
  const assigneeIds = [
    ...new Set(
      templates
        .map((t) => t.assignee_id)
        .filter((v): v is string => Boolean(v)),
    ),
  ];
  const seriesIds = [...new Set(templates.map((t) => t.series_id))];
  const [profiles, series] = await Promise.all([
    assigneeIds.length
      ? supabase
          .from("profiles")
          .select("id, full_name, email")
          .in("id", assigneeIds)
      : Promise.resolve({
          data: [] as { id: string; full_name: string; email: string }[],
        }),
    supabase.from("issue_series").select("id, title").in("id", seriesIds),
  ]);
  const names = new Map(
    (profiles.data ?? []).map((p) => [p.id, p.full_name || p.email]),
  );
  const titles = new Map((series.data ?? []).map((s) => [s.id, s.title]));
  return templates.map((t) => ({
    ...t,
    assignee_name: t.assignee_id ? (names.get(t.assignee_id) ?? null) : null,
    series_title: titles.get(t.series_id) ?? null,
  }));
}

export async function listSeries(
  showInactive: boolean,
): Promise<IssueSeriesRow[]> {
  const supabase = await createClient();
  let q = supabase
    .from("issue_series")
    .select("*")
    .order("last_seen_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (!showInactive) q = q.eq("is_active", true);
  const { data, error } = await q;
  if (error)
    throw new Error(`Could not load recurring issues: ${error.message}`);
  return data ?? [];
}

export async function listTemplates(
  seriesId?: string,
): Promise<TemplateWithNames[]> {
  const supabase = await createClient();
  let q = supabase
    .from("recurring_templates")
    .select("*")
    .order("is_active", { ascending: false })
    .order("next_run_at", { ascending: true, nullsFirst: false });
  if (seriesId) q = q.eq("series_id", seriesId);
  const { data, error } = await q;
  if (error)
    throw new Error(`Could not load scheduled tasks: ${error.message}`);
  return withNames(data ?? []);
}

export async function getSeries(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("issue_series")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  return data;
}

export async function getTemplate(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("recurring_templates")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  return data;
}

/** All occurrences (tickets) of a series, newest first. */
export async function getOccurrences(
  seriesId: string,
): Promise<TicketListItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets_view")
    .select(TICKET_LIST_COLUMNS)
    .eq("series_id", seriesId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Could not load occurrences: ${error.message}`);
  return (data ?? []) as TicketListItem[];
}
