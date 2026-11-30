import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { PRIORITIES, STATUSES } from "@/lib/labels";
import type {
  ProfileRow,
  IssueSeriesRow,
  TicketPriority,
  TicketStatus,
  TicketViewRow,
} from "@/types/database";

export const PAGE_SIZE = 25;

export type TicketSort = "target" | "created" | "updated" | "priority";

export type TicketFilters = {
  q: string;
  /** "active" (default: open / in progress / on hold), "all", or a specific status. */
  status: "active" | "all" | TicketStatus;
  priority: TicketPriority | "";
  /** profile id, "me", "unassigned" or "" */
  assignee: string;
  recurring: boolean;
  /** "", "overdue" or "due_soon" */
  due: "" | "overdue" | "due_soon";
  sort: TicketSort;
  page: number;
};

const first = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? "";

export function parseTicketFilters(
  sp: Record<string, string | string[] | undefined>,
): TicketFilters {
  const status = first(sp.status);
  const priority = first(sp.priority);
  const due = first(sp.due);
  const sort = first(sp.sort);
  const page = Number.parseInt(first(sp.page), 10);
  return {
    q: first(sp.q).trim().slice(0, 100),
    status:
      status === "all" || (STATUSES as string[]).includes(status)
        ? (status as TicketFilters["status"])
        : "active",
    priority: (PRIORITIES as string[]).includes(priority)
      ? (priority as TicketPriority)
      : "",
    assignee: first(sp.assignee).slice(0, 64),
    recurring: first(sp.recurring) === "1",
    due: due === "overdue" || due === "due_soon" ? due : "",
    sort: (["target", "created", "updated", "priority"] as const).includes(
      sort as TicketSort,
    )
      ? (sort as TicketSort)
      : "target",
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

export const TICKET_LIST_COLUMNS =
  "id, ticket_key, title, priority, status, source, is_recurring, occurrence_number, assignee_id, assignee_name, reporter_name, contact_name, contact_email, target_at, created_at, updated_at, hold_started_at, total_hold_seconds, target_state, resolved_late";

export type TicketListItem = Pick<
  TicketViewRow,
  | "id"
  | "ticket_key"
  | "title"
  | "priority"
  | "status"
  | "source"
  | "is_recurring"
  | "occurrence_number"
  | "assignee_id"
  | "assignee_name"
  | "reporter_name"
  | "contact_name"
  | "contact_email"
  | "target_at"
  | "created_at"
  | "updated_at"
  | "hold_started_at"
  | "total_hold_seconds"
  | "target_state"
  | "resolved_late"
>;

/** Remove characters that have meaning in PostgREST filter syntax. */
function sanitizeSearch(q: string) {
  return q
    .replace(/[,()*%\\:."'`]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function listTickets(
  filters: TicketFilters,
  currentUserId: string,
) {
  const supabase = await createClient();
  let query = supabase
    .from("tickets_view")
    .select(TICKET_LIST_COLUMNS, { count: "exact" });

  // Status
  if (filters.status === "active")
    query = query.in("status", ["open", "in_progress", "on_hold"]);
  else if (filters.status !== "all") query = query.eq("status", filters.status);

  if (filters.priority) query = query.eq("priority", filters.priority);

  if (filters.assignee === "me") query = query.eq("assignee_id", currentUserId);
  else if (filters.assignee === "unassigned")
    query = query.is("assignee_id", null);
  else if (/^[0-9a-f-]{36}$/i.test(filters.assignee))
    query = query.eq("assignee_id", filters.assignee);

  if (filters.recurring) query = query.eq("is_recurring", true);
  if (filters.due) query = query.eq("target_state", filters.due);

  // Search: ticket number (MTS-12 / 12) or words in title/description
  const q = filters.q;
  const numberMatch = q.match(/^(?:mts-?)?0*(\d{1,9})$/i);
  if (numberMatch) {
    query = query.eq("number", Number(numberMatch[1]));
  } else if (q) {
    const clean = sanitizeSearch(q);
    if (clean) {
      query = query.or(
        `title.ilike.*${clean}*,search_vector.wfts(english).${clean}`,
      );
    }
  }

  // Sort
  switch (filters.sort) {
    case "created":
      query = query.order("created_at", { ascending: false });
      break;
    case "updated":
      query = query.order("updated_at", { ascending: false });
      break;
    case "priority":
      query = query
        .order("priority", { ascending: true })
        .order("target_at", { ascending: true });
      break;
    default:
      query = query.order("target_at", { ascending: true });
  }
  query = query.order("number", { ascending: false });

  const from = (filters.page - 1) * PAGE_SIZE;
  const { data, count, error } = await query.range(from, from + PAGE_SIZE - 1);
  if (error) throw new Error(`Could not load tickets: ${error.message}`);

  return { tickets: (data ?? []) as TicketListItem[], total: count ?? 0 };
}

export async function getTicketByKey(key: string) {
  const supabase = await createClient();
  const match = key.match(/^MTS-0*(\d{1,9})$/i);
  if (!match) return null;
  const { data, error } = await supabase
    .from("tickets_view")
    .select("*")
    .eq("number", Number(match[1]))
    .maybeSingle();
  if (error) throw new Error(`Could not load ticket: ${error.message}`);
  return data as TicketViewRow | null;
}

export type StaffOption = Pick<
  ProfileRow,
  "id" | "full_name" | "email" | "role" | "is_available"
> & { support_level?: ProfileRow["support_level"] };

/** Active Admins and Customer Service users (for assignee pickers). */
export const getStaffOptions = cache(async (): Promise<StaffOption[]> => {
  const supabase = await createClient();
  const withLevel = await supabase
    .from("profiles")
    .select("id, full_name, email, role, is_available, support_level")
    .in("role", ["admin", "agent"])
    .eq("is_active", true)
    .order("full_name");
  if (!withLevel.error) return withLevel.data ?? [];
  // Migration 011 not run yet: fall back to the old columns.
  const { data } = await supabase
    .from("profiles")
    .select("id, full_name, email, role, is_available")
    .in("role", ["admin", "agent"])
    .eq("is_active", true)
    .order("full_name");
  return data ?? [];
});

export type SeriesOption = Pick<
  IssueSeriesRow,
  "id" | "title" | "occurrence_count"
>;

export const getSeriesOptions = cache(async (): Promise<SeriesOption[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("issue_series")
    .select("id, title, occurrence_count")
    .eq("is_active", true)
    .order("last_seen_at", { ascending: false, nullsFirst: false })
    .limit(200);
  return data ?? [];
});

export const getDueSoonRatio = cache(async (): Promise<number> => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_due_soon_ratio");
  return typeof data === "number" ? data : Number(data ?? 0.25) || 0.25;
});

export const getPrioritySettings = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("priority_settings")
    .select("*")
    .order("sort_order");
  return data ?? [];
});
