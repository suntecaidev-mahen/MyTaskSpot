import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  CHAT_ALLOWED_TYPES,
  CHAT_BUCKET,
  CHAT_MAX_BYTES,
  CHAT_MAX_FILES_PER_CHAT,
  CHAT_MAX_FILES_PER_MESSAGE,
  authChat,
  chatUploadPath,
  fail,
  json,
} from "@/lib/chat/server";

const schema = z.object({
  files: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        size: z.number().int().positive(),
        type: z.string().max(100),
      }),
    )
    .min(1)
    .max(CHAT_MAX_FILES_PER_MESSAGE),
});

/**
 * Member asks to upload files: returns one-time signed upload URLs so the
 * browser sends the file straight to private storage (no size limit issues
 * on the app server). Files are only attached once the message is sent.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/chat/[id]/uploads">) {
  const { id } = await ctx.params;
  const session = await authChat(req, id);
  if (!session) return fail("This chat was not found or has expired.", 404);
  if (session.status === "ended") return fail("This chat has ended.", 409);

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return fail(`You can send up to ${CHAT_MAX_FILES_PER_MESSAGE} files at a time.`);

  for (const f of parsed.data.files) {
    if (!CHAT_ALLOWED_TYPES[f.type])
      return fail(`"${f.name}" isn't a supported file. Send screenshots (PNG, JPG) or videos (MP4, MOV, WEBM).`);
    if (f.size > CHAT_MAX_BYTES)
      return fail(`"${f.name}" is larger than 20 MB.`);
  }

  const db = createAdminClient();
  const { count } = await db
    .from("ticket_attachments")
    .select("id", { count: "exact", head: true })
    .eq("ticket_id", session.ticket_id)
    .like("storage_path", `${session.ticket_id}/chat-%`);
  if ((count ?? 0) + parsed.data.files.length > CHAT_MAX_FILES_PER_CHAT)
    return fail("This chat has reached its file limit.", 429);

  const uploads = [];
  for (const f of parsed.data.files) {
    const path = chatUploadPath(session.ticket_id, f.name);
    const { data, error } = await db.storage
      .from(CHAT_BUCKET)
      .createSignedUploadUrl(path);
    if (error || !data) return fail("Could not prepare the upload. Please try again.", 500);
    uploads.push({ name: f.name, path: data.path, token: data.token });
  }
  return json({ uploads });
}
