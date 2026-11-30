import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { fail, hashToken, ipHash, json, newChatToken } from "@/lib/chat/server";

const schema = z.object({
  name: z.string().trim().min(1, "Please enter your name.").max(100),
  email: z.email("Please enter a valid email address.").max(254),
  card: z
    .string()
    .trim()
    .min(1, "Please enter your loyalty card number.")
    .max(40, "Loyalty card number is too long.")
    .regex(/^[A-Za-z0-9\- ]+$/, "Loyalty card number can only contain letters, numbers and dashes."),
  description: z
    .string()
    .trim()
    .min(5, "Please describe the issue.")
    .max(5000, "Please keep the description under 5,000 characters."),
  /** honeypot: real people leave this empty */
  website: z.string().max(0).optional(),
});

/** Public: a member starts a chat -> a ticket is created. */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("Invalid request.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    // Bots fill the hidden field - pretend nothing is wrong but do nothing.
    if (parsed.error.issues.some((i) => i.path[0] === "website"))
      return fail("Please try again.", 400);
    return fail(parsed.error.issues[0]?.message ?? "Please check the form.");
  }

  const token = newChatToken();
  const db = createAdminClient();
  const { data, error } = await db.rpc("start_chat_ticket", {
    p_name: parsed.data.name,
    p_email: parsed.data.email,
    p_card: parsed.data.card,
    p_description: parsed.data.description,
    p_token_hash: hashToken(token),
    p_ip_hash: ipHash(req),
  });
  if (error) {
    // Our own SQL messages (P0001) are written for members.
    if (error.code === "P0001") return fail(error.message, 429);
    console.error("chat start failed", error.message);
    return fail("Sorry, the chat could not be started. Please try again.", 500);
  }
  const row = Array.isArray(data) ? data[0] : null;
  if (!row) return fail("Sorry, the chat could not be started.", 500);

  return json({
    sessionId: row.session_id,
    ticketKey: row.ticket_key,
    token,
  });
}
