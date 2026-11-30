import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  CHAT_ALLOWED_TYPES,
  CHAT_BUCKET,
  CHAT_MAX_BYTES,
  CHAT_MAX_FILES_PER_MESSAGE,
  CHAT_MAX_MESSAGE,
  authChat,
  fail,
  json,
} from "@/lib/chat/server";

const schema = z.object({
  body: z.string().max(CHAT_MAX_MESSAGE, "Message is too long.").default(""),
  paths: z.array(z.string().max(400)).max(CHAT_MAX_FILES_PER_MESSAGE).default([]),
});

/** Member sends a message (and/or files they just uploaded). */
export async function POST(req: Request, ctx: RouteContext<"/api/chat/[id]/messages">) {
  const { id } = await ctx.params;
  const session = await authChat(req, id);
  if (!session) return fail("This chat was not found or has expired.", 404);
  if (session.status === "ended") return fail("This chat has ended. Please start a new chat.", 409);
  if (!session.contact_id) return fail("This chat can no longer receive messages.", 409);

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid message.");
  const text = parsed.data.body.trim();
  const paths = [...new Set(parsed.data.paths)];
  if (!text && paths.length === 0) return fail("Write a message first.");

  const db = createAdminClient();
  const { data: ticket } = await db
    .from("tickets")
    .select("status")
    .eq("id", session.ticket_id)
    .maybeSingle();
  if (!ticket) return fail("This chat's ticket no longer exists.", 404);
  if (ticket.status === "closed")
    return fail("This ticket is closed. Please start a new chat for a new issue.", 409);

  // Flood protection: 30 messages per 5 minutes
  const { count } = await db
    .from("ticket_comments")
    .select("id", { count: "exact", head: true })
    .eq("ticket_id", session.ticket_id)
    .eq("author_contact_id", session.contact_id)
    .gt("created_at", new Date(Date.now() - 5 * 60_000).toISOString());
  if ((count ?? 0) >= 30)
    return fail("You're sending messages very quickly. Please wait a moment.", 429);

  // Check the uploaded files really exist in this chat's folder
  const files: { path: string; name: string; type: string; size: number }[] = [];
  if (paths.length) {
    const prefix = `${session.ticket_id}/chat-`;
    if (paths.some((p) => !p.startsWith(prefix) || p.includes("..")))
      return fail("Invalid file.");
    const { data: already } = await db
      .from("ticket_attachments")
      .select("storage_path")
      .in("storage_path", paths);
    if (already?.length) return fail("That file was already sent.");
    const { data: listed } = await db.storage
      .from(CHAT_BUCKET)
      .list(session.ticket_id, { limit: 1000, search: "chat-" });
    for (const p of paths) {
      const objName = p.slice(session.ticket_id.length + 1);
      const obj = listed?.find((o) => o.name === objName);
      const meta = (obj?.metadata ?? {}) as { size?: number; mimetype?: string };
      if (!obj) return fail("A file didn't finish uploading. Please attach it again.");
      const type = meta.mimetype ?? "";
      if (!CHAT_ALLOWED_TYPES[type] || (meta.size ?? 0) > CHAT_MAX_BYTES) {
        await db.storage.from(CHAT_BUCKET).remove([p]);
        return fail("That file type or size isn't allowed.");
      }
      files.push({
        path: p,
        // chat-<uuid>-<name>
        name: objName.replace(/^chat-[0-9a-f-]{36}-/i, ""),
        type,
        size: meta.size ?? 0,
      });
    }
  }

  const { data: comment, error } = await db
    .from("ticket_comments")
    .insert({
      ticket_id: session.ticket_id,
      author_contact_id: session.contact_id,
      visibility: "public",
      source: "chat",
      body:
        text ||
        `📎 Sent ${files.length} ${files.length === 1 ? "file" : "files"}`,
    })
    .select("id")
    .single();
  if (error || !comment) {
    console.error("chat message failed", error?.message);
    return fail("Your message could not be sent. Please try again.", 500);
  }

  if (files.length) {
    const { error: attErr } = await db.from("ticket_attachments").insert(
      files.map((f) => ({
        ticket_id: session.ticket_id,
        comment_id: comment.id,
        storage_path: f.path,
        file_name: f.name,
        content_type: f.type,
        size_bytes: f.size,
      })),
    );
    if (attErr) console.error("chat attachment failed", attErr.message);
  }

  await db
    .from("chat_sessions")
    .update({ member_last_seen_at: new Date().toISOString() })
    .eq("id", session.id);

  return json({ ok: true, id: comment.id });
}
