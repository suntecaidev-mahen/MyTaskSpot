import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ChatSessionRow, TicketViewRow } from "@/types/database";

export type ChatListItem = Pick<
  ChatSessionRow,
  | "id"
  | "ticket_id"
  | "contact_id"
  | "member_name"
  | "member_email"
  | "loyalty_card"
  | "status"
  | "member_last_seen_at"
  | "member_last_message_at"
  | "staff_last_message_at"
  | "staff_last_read_at"
  | "created_at"
> & {
  ticket: Pick<
    TicketViewRow,
    | "ticket_key"
    | "title"
    | "description"
    | "status"
    | "priority"
    | "assignee_id"
    | "assignee_name"
    | "support_level"
  > | null;
  unread: boolean;
};

const isUnread = (c: Pick<ChatSessionRow, "member_last_message_at" | "staff_last_read_at">) =>
  !c.staff_last_read_at || c.member_last_message_at > c.staff_last_read_at;

/** Staff: chats, newest activity first. "open" = ticket not resolved/closed. */
export async function listChats(view: "open" | "all", meId: string, mine: boolean) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("chat_sessions")
    .select(
      "id, ticket_id, contact_id, member_name, member_email, loyalty_card, status, member_last_seen_at, member_last_message_at, staff_last_message_at, staff_last_read_at, created_at",
    )
    .order("member_last_message_at", { ascending: false })
    .limit(300);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  if (!rows.length) return [] as ChatListItem[];

  const { data: tickets } = await supabase
    .from("tickets_view")
    .select("id, ticket_key, title, description, status, priority, assignee_id, assignee_name, support_level")
    .in(
      "id",
      rows.map((r) => r.ticket_id),
    );
  const byId = new Map((tickets ?? []).map((t) => [t.id, t]));

  return rows
    .map((r) => ({ ...r, ticket: byId.get(r.ticket_id) ?? null, unread: isUnread(r) }))
    .filter((r) =>
      view === "all"
        ? true
        : r.ticket && r.ticket.status !== "resolved" && r.ticket.status !== "closed",
    )
    .filter((r) => !mine || r.ticket?.assignee_id === meId) as ChatListItem[];
}

/** Unread internal team-chat messages for the signed-in user. 0 if 016 isn't run. */
export async function countTeamUnread(): Promise<number> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("team_chat_unread");
    return error ? 0 : Number(data ?? 0);
  } catch {
    return 0;
  }
}

/** Number of chats with unread member messages (sidebar badge). 0 if 012 isn't run. */
export async function countUnreadChats(): Promise<number> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("chat_sessions")
      .select("member_last_message_at, staff_last_read_at")
      .gt("member_last_message_at", new Date(Date.now() - 14 * 86_400_000).toISOString())
      .limit(500);
    if (error) return 0;
    return (data ?? []).filter(isUnread).length;
  } catch {
    return 0;
  }
}
