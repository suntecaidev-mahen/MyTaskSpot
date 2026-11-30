import "server-only";
import { createClient } from "@/lib/supabase/server";
import { PRIORITIES } from "@/lib/labels";
import type { TicketPriority, TicketViewRow } from "@/types/database";

export type BoardFilters = {
  q: string;
  /** "", "me", "unassigned" or a profile id */
  owner: string;
  /** created within N days ("" = any) */
  created: "" | "1" | "7" | "30" | "90";
  /** "", "1" / "7" = activity within N days, "stale" = no activity for 7+ days */
  activity: "" | "1" | "7" | "stale";
  priority: TicketPriority | "";
};

const first = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? "";

export function parseBoardFilters(
  sp: Record<string, string | string[] | undefined>,
): BoardFilters {
  const created = first(sp.created);
  const activity = first(sp.activity);
  const priority = first(sp.priority);
  return {
    q: first(sp.q).trim().slice(0, 100),
    owner: first(sp.owner).slice(0, 64),
    created: (["1", "7", "30", "90"] as const).includes(
      created as "1" | "7" | "30" | "90",
    )
      ? (created as BoardFilters["created"])
      : "",
    activity: (["1", "7", "stale"] as const).includes(
      activity as "1" | "7" | "stale",
    )
      ? (activity as BoardFilters["activity"])
      : "",
    priority: (PRIORITIES as string[]).includes(priority)
      ? (priority as TicketPriority)
      : "",
  };
}

export const BOARD_COLUMNS =
  "id, ticket_key, title, priority, status, support_level, escalated_at, assignee_id, assignee_name, reporter_name, contact_name, contact_email, created_at, updated_at, last_activity_at, target_at, target_state, is_recurring";

export type BoardTicket = Pick<
  TicketViewRow,
  | "id"
  | "ticket_key"
  | "title"
  | "priority"
  | "status"
  | "support_level"
  | "escalated_at"
  | "assignee_id"
  | "assignee_name"
  | "reporter_name"
  | "contact_name"
  | "contact_email"
  | "created_at"
  | "updated_at"
  | "last_activity_at"
  | "target_at"
  | "target_state"
  | "is_recurring"
>;

const DAY = 86_400_000;

/** Active tickets (all levels) + the most recent resolved / closed ones. */
export async function getBoardTickets(
  f: BoardFilters,
  currentUserId: string,
  now: number,
): Promise<{ active: BoardTicket[]; resolved: BoardTicket[]; closed: BoardTicket[]; truncated: boolean }> {
  const supabase = await createClient();

  const build = () => {
    let query = supabase.from("tickets_view").select(BOARD_COLUMNS);
    if (f.priority) query = query.eq("priority", f.priority);
    if (f.owner === "me") query = query.eq("assignee_id", currentUserId);
    else if (f.owner === "unassigned") query = query.is("assignee_id", null);
    else if (/^[0-9a-f-]{36}$/i.test(f.owner))
      query = query.eq("assignee_id", f.owner);
    if (f.created)
      query = query.gte(
        "created_at",
        new Date(now - Number(f.created) * DAY).toISOString(),
      );
    if (f.activity === "stale")
      query = query.lt("last_activity_at", new Date(now - 7 * DAY).toISOString());
    else if (f.activity)
      query = query.gte(
        "last_activity_at",
        new Date(now - Number(f.activity) * DAY).toISOString(),
      );
    const num = f.q.match(/^(?:mts-?)?0*(\d{1,9})$/i);
    if (num) query = query.eq("number", Number(num[1]));
    else if (f.q) {
      const clean = f.q.replace(/[,()*%\\:."'`]/g, " ").replace(/\s+/g, " ").trim();
      if (clean) query = query.ilike("title", `%${clean}%`);
    }
    return query;
  };

  const LIMIT = 600;
  const [active, resolved, closed] = await Promise.all([
    build()
      .in("status", ["open", "in_progress", "on_hold"])
      .order("target_at", { ascending: true })
      .limit(LIMIT),
    build()
      .eq("status", "resolved")
      .order("updated_at", { ascending: false })
      .limit(50),
    build()
      .eq("status", "closed")
      .order("updated_at", { ascending: false })
      .limit(50),
  ]);
  const err = active.error ?? resolved.error ?? closed.error;
  if (err) throw new Error(`Could not load the board: ${err.message}`);

  return {
    active: (active.data ?? []) as BoardTicket[],
    resolved: (resolved.data ?? []) as BoardTicket[],
    closed: (closed.data ?? []) as BoardTicket[],
    truncated: (active.data?.length ?? 0) >= LIMIT,
  };
}
