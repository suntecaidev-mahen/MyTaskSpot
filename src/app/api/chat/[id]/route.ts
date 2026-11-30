import { createAdminClient } from "@/lib/supabase/admin";
import { authChat, fail, json, loadChatMessages } from "@/lib/chat/server";

/** Member polls for new messages (header x-chat-token). */
export async function GET(req: Request, ctx: RouteContext<"/api/chat/[id]">) {
  const { id } = await ctx.params;
  const session = await authChat(req, id);
  if (!session) return fail("This chat was not found or has expired.", 404);

  const after = new URL(req.url).searchParams.get("after");
  const db = createAdminClient();
  const [{ data: ticket }, messages] = await Promise.all([
    db
      .from("tickets")
      .select("ticket_key, title, description, status")
      .eq("id", session.ticket_id)
      .maybeSingle(),
    loadChatMessages(session.ticket_id, after),
  ]);
  if (!ticket) return fail("This chat's ticket no longer exists.", 404);

  // "Member is here" marker (used to skip email copies while they're chatting)
  if (Date.now() - Date.parse(session.member_last_seen_at) > 20_000) {
    await db
      .from("chat_sessions")
      .update({ member_last_seen_at: new Date().toISOString() })
      .eq("id", session.id);
  }

  return json({
    ticket: {
      key: ticket.ticket_key,
      status: ticket.status,
      description: ticket.description,
      createdAt: session.created_at,
    },
    memberName: session.member_name,
    ended: session.status === "ended",
    messages,
  });
}
