import "server-only";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ChatSessionRow } from "@/types/database";

export const CHAT_BUCKET = "ticket-attachments";
export const CHAT_MAX_BYTES = 20 * 1024 * 1024;
export const CHAT_MAX_FILES_PER_MESSAGE = 5;
export const CHAT_MAX_FILES_PER_CHAT = 40;
export const CHAT_MAX_MESSAGE = 4000;

/** Screenshots and screen recordings only. */
export const CHAT_ALLOWED_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/heic": "heic",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

export const newChatToken = () => randomBytes(32).toString("base64url");
export const hashToken = (t: string) =>
  createHash("sha256").update(t).digest("hex");

/** Hashed client IP (for rate limiting only - the IP itself is never stored). */
export function ipHash(req: Request) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "";
  if (!ip) return null;
  const salt = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "mytaskspot";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

export const json = (data: unknown, status = 200) =>
  NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });

export const fail = (message: string, status = 400) =>
  json({ error: message }, status);

/** Loads the chat and checks the member's secret key. */
export async function authChat(
  req: Request,
  id: string,
): Promise<ChatSessionRow | null> {
  const token = req.headers.get("x-chat-token") ?? "";
  if (!token || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = createAdminClient();
  const { data } = await db
    .from("chat_sessions")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const a = Buffer.from(hashToken(token));
  const b = Buffer.from(data.token_hash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return data as ChatSessionRow;
}

export function safeFileName(name: string) {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.\- ]+/g, "")
    .replace(/\s+/g, "_")
    .slice(-80);
  return cleaned || "file";
}

/** storage path for a member upload: <ticket>/chat-<uuid>-<name> */
export const chatUploadPath = (ticketId: string, name: string) =>
  `${ticketId}/chat-${randomUUID()}-${safeFileName(name)}`;

export type ChatMessage = {
  id: string;
  from: "member" | "staff";
  name: string;
  body: string;
  created_at: string;
  attachments: { id: string; name: string; type: string | null; url: string | null }[];
};

/** Public conversation of a chat ticket (never internal notes). */
export async function loadChatMessages(
  ticketId: string,
  after?: string | null,
): Promise<ChatMessage[]> {
  const db = createAdminClient();
  let query = db
    .from("ticket_comments")
    .select("id, author_id, author_contact_id, body, created_at")
    .eq("ticket_id", ticketId)
    .eq("visibility", "public")
    .order("created_at", { ascending: true })
    .limit(500);
  if (after && !Number.isNaN(Date.parse(after)))
    query = query.gt("created_at", after);
  const { data: comments } = await query;
  const rows = comments ?? [];
  if (rows.length === 0) return [];

  const staffIds = [
    ...new Set(rows.map((r) => r.author_id).filter((v): v is string => Boolean(v))),
  ];
  const [profiles, files] = await Promise.all([
    staffIds.length
      ? db.from("profiles").select("id, full_name, email").in("id", staffIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string; email: string }[] }),
    db
      .from("ticket_attachments")
      .select("id, comment_id, storage_path, file_name, content_type")
      .in(
        "comment_id",
        rows.map((r) => r.id),
      ),
  ]);
  const firstName = new Map(
    (profiles.data ?? []).map((p) => [
      p.id,
      (p.full_name || "Customer Service").split(/\s+/)[0],
    ]),
  );
  const fileRows = files.data ?? [];
  const signed = fileRows.length
    ? (
        await db.storage
          .from(CHAT_BUCKET)
          .createSignedUrls(
            fileRows.map((f) => f.storage_path),
            60 * 60,
          )
      ).data ?? []
    : [];
  const urlByPath = new Map(signed.map((s) => [s.path, s.signedUrl]));

  return rows.map((r) => ({
    id: r.id,
    from: r.author_contact_id ? "member" : "staff",
    name: r.author_contact_id
      ? "You"
      : `${firstName.get(r.author_id ?? "") ?? "Customer Service"} · Customer Service`,
    body: r.body,
    created_at: r.created_at,
    attachments: fileRows
      .filter((f) => f.comment_id === r.id)
      .map((f) => ({
        id: f.id,
        name: f.file_name,
        type: f.content_type,
        url: urlByPath.get(f.storage_path) ?? null,
      })),
  }));
}
