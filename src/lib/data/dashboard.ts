import "server-only";
import { createClient } from "@/lib/supabase/server";
import type {
  DashboardStats,
  IssueSeriesRow,
  RecurringTemplateRow,
} from "@/types/database";

const EMPTY: DashboardStats = {
  by_priority: { P0: 0, P1: 0, P2: 0, P3: 0 },
  by_status: { open: 0, in_progress: 0, on_hold: 0, resolved: 0, closed: 0 },
  overdue: 0,
  due_soon: 0,
  my_open: 0,
  unassigned: 0,
  recurring_open: 0,
  resolved_7d: 0,
  active_series: 0,
};

export async function getDashboardStats(): Promise<DashboardStats> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_dashboard_stats");
  if (error) throw new Error(`Could not load dashboard: ${error.message}`);
  const s = (data ?? {}) as Partial<DashboardStats>;
  return {
    ...EMPTY,
    ...s,
    by_priority: { ...EMPTY.by_priority, ...s.by_priority },
    by_status: { ...EMPTY.by_status, ...s.by_status },
  };
}

export type SeriesSummary = Pick<
  IssueSeriesRow,
  "id" | "title" | "occurrence_count" | "last_seen_at"
>;
export type UpcomingTemplate = Pick<
  RecurringTemplateRow,
  "id" | "title" | "priority" | "next_run_at" | "series_id"
>;

/** Staff only: most frequent recurring issues and the next scheduled tasks. */
export async function getRecurringSummary() {
  const supabase = await createClient();
  const [series, templates] = await Promise.all([
    supabase
      .from("issue_series")
      .select("id, title, occurrence_count, last_seen_at")
      .eq("is_active", true)
      .gt("occurrence_count", 0)
      .order("occurrence_count", { ascending: false })
      .order("last_seen_at", { ascending: false, nullsFirst: false })
      .limit(5),
    supabase
      .from("recurring_templates")
      .select("id, title, priority, next_run_at, series_id")
      .eq("is_active", true)
      .order("next_run_at", { ascending: true, nullsFirst: false })
      .limit(5),
  ]);
  return {
    topSeries: (series.data ?? []) as SeriesSummary[],
    upcoming: (templates.data ?? []) as UpcomingTemplate[],
  };
}
