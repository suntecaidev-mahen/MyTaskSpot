import { createAdminClient } from "@/lib/supabase/admin";
import { authChat, fail, json } from "@/lib/chat/server";

/** Member closes the chat window for good. The ticket stays open for CS. */
export async function POST(req: Request, ctx: RouteContext<"/api/chat/[id]/end">) {
  const { id } = await ctx.params;
  const session = await authChat(req, id);
  if (!session) return fail("This chat was not found.", 404);
  const db = createAdminClient();
  await db
    .from("chat_sessions")
    .update({
      status: "ended",
      // allow email copies straight away
      member_last_seen_at: new Date(0).toISOString(),
    })
    .eq("id", session.id);
  return json({ ok: true });
}
