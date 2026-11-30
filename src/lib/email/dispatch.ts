import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import { emailConfig, getResend } from "./config";
import { renderEmail, type EmailEvent } from "./templates";
import type { EmailOutboxRow, TicketViewRow } from "@/types/database";

const MAX_ATTEMPTS = 5;
const BATCH = 40;
/** A claimed row that isn't finished within this time is retried (e.g. the function crashed). */
const CLAIM_MINUTES = 10;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type DispatchResult = {
  claimed: number;
  sent: number;
  failed: number;
  retrying: number;
  skipped: number;
};

/**
 * Send queued emails from email_outbox. Safe to call concurrently: rows are
 * claimed (status 'sending') before sending. Called by pg_cron through
 * /api/cron/dispatch-emails, or by an admin from the Email log page.
 */
export async function dispatchPendingEmails(): Promise<DispatchResult> {
  const cfg = emailConfig();
  if (!cfg.apiKey || !cfg.from) {
    throw new Error(
      "Email is not configured: set RESEND_API_KEY and EMAIL_FROM.",
    );
  }

  const db = createAdminClient();
  const now = new Date();
  const result: DispatchResult = {
    claimed: 0,
    sent: 0,
    failed: 0,
    retrying: 0,
    skipped: 0,
  };

  // 1) Find due rows (pending, or stuck in 'sending').
  const { data: due, error } = await db
    .from("email_outbox")
    .select("id")
    .in("status", ["pending", "sending"])
    .lte("next_attempt_at", now.toISOString())
    .order("next_attempt_at")
    .limit(BATCH);
  if (error) throw new Error(`Could not read outbox: ${error.message}`);
  if (!due?.length) return result;

  // 2) Claim them.
  const { data: rows, error: claimError } = await db
    .from("email_outbox")
    .update({
      status: "sending",
      next_attempt_at: new Date(
        now.getTime() + CLAIM_MINUTES * 60_000,
      ).toISOString(),
    })
    .in(
      "id",
      due.map((r) => r.id),
    )
    .in("status", ["pending", "sending"])
    .lte("next_attempt_at", now.toISOString())
    .select("*");
  if (claimError)
    throw new Error(`Could not claim outbox rows: ${claimError.message}`);
  const claimed = (rows ?? []) as EmailOutboxRow[];
  result.claimed = claimed.length;
  if (!claimed.length) return result;

  // 3) Load what the templates need.
  const ticketIds = [
    ...new Set(
      claimed.map((r) => r.ticket_id).filter((v): v is string => Boolean(v)),
    ),
  ];
  const profileIds = [
    ...new Set(
      claimed
        .map((r) => r.recipient_profile_id)
        .filter((v): v is string => Boolean(v)),
    ),
  ];
  const contactIds = [
    ...new Set(
      claimed
        .map((r) => r.recipient_contact_id)
        .filter((v): v is string => Boolean(v)),
    ),
  ];
  const commentIds = [
    ...new Set(
      claimed
        .map((r) => (r.payload as { comment_id?: string } | null)?.comment_id)
        .filter((v): v is string => Boolean(v)),
    ),
  ];

  const [tickets, profiles, contacts, comments] = await Promise.all([
    ticketIds.length
      ? db.from("tickets_view").select("*").in("id", ticketIds)
      : Promise.resolve({ data: [] as TicketViewRow[] }),
    profileIds.length
      ? db
          .from("profiles")
          .select("id, full_name, email, role")
          .in("id", profileIds)
      : Promise.resolve({
          data: [] as {
            id: string;
            full_name: string;
            email: string;
            role: string;
          }[],
        }),
    contactIds.length
      ? db.from("contacts").select("id, name, email").in("id", contactIds)
      : Promise.resolve({
          data: [] as { id: string; name: string | null; email: string }[],
        }),
    commentIds.length
      ? db
          .from("ticket_comments")
          .select("id, body, author_id, author_contact_id")
          .in("id", commentIds)
      : Promise.resolve({
          data: [] as {
            id: string;
            body: string;
            author_id: string | null;
            author_contact_id: string | null;
          }[],
        }),
  ]);
  const ticketMap = new Map(
    (tickets.data ?? []).map((t) => [t.id, t as TicketViewRow]),
  );
  const profileMap = new Map((profiles.data ?? []).map((p) => [p.id, p]));
  const contactMap = new Map((contacts.data ?? []).map((c) => [c.id, c]));
  const commentMap = new Map((comments.data ?? []).map((c) => [c.id, c]));

  // Author names for comments
  const authorIds = [
    ...new Set(
      (comments.data ?? [])
        .map((c) => c.author_id)
        .filter((v): v is string => Boolean(v)),
    ),
  ];
  const authorContactIds = [
    ...new Set(
      (comments.data ?? [])
        .map((c) => c.author_contact_id)
        .filter((v): v is string => Boolean(v)),
    ),
  ];
  const [authors, authorContacts] = await Promise.all([
    authorIds.length
      ? db.from("profiles").select("id, full_name, email").in("id", authorIds)
      : Promise.resolve({
          data: [] as { id: string; full_name: string; email: string }[],
        }),
    authorContactIds.length
      ? db.from("contacts").select("id, name, email").in("id", authorContactIds)
      : Promise.resolve({
          data: [] as { id: string; name: string | null; email: string }[],
        }),
  ]);
  const authorName = new Map<string, string>([
    ...(authors.data ?? []).map(
      (a) => [a.id, a.full_name || a.email] as [string, string],
    ),
    ...(authorContacts.data ?? []).map(
      (c) => [c.id, c.name || c.email] as [string, string],
    ),
  ]);

  // Latest public staff reply = resolution note for "resolved" emails
  const resolvedTicketIds = claimed
    .filter((r) => r.event === "resolved" && r.ticket_id)
    .map((r) => r.ticket_id!);
  const resolutionNotes = new Map<
    string,
    { body: string; authorName: string }
  >();
  for (const tid of [...new Set(resolvedTicketIds)]) {
    const { data: c } = await db
      .from("ticket_comments")
      .select("body, author_id")
      .eq("ticket_id", tid)
      .eq("visibility", "public")
      .not("author_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (c) resolutionNotes.set(tid, { body: c.body, authorName: "" });
  }

  // Live chat (012): who is currently in a chat window
  const chatSeen = new Map<string, number>();
  if (ticketIds.length) {
    const { data: chats } = await db
      .from("chat_sessions")
      .select("ticket_id, member_last_seen_at, status")
      .in("ticket_id", ticketIds);
    for (const c of chats ?? [])
      if (c.status === "open")
        chatSeen.set(c.ticket_id, Date.parse(c.member_last_seen_at));
  }
  const notifiedChat = new Set<string>();

  const cancel = async (id: string, reason: string) => {
    await db
      .from("email_outbox")
      .update({ status: "cancelled", last_error: reason })
      .eq("id", id);
    result.skipped++;
  };

  const resend = getResend();

  // 4) Send one by one (Resend default limit: 10 requests/second per team).
  for (const row of claimed) {
    const ticket = row.ticket_id ? ticketMap.get(row.ticket_id) : undefined;
    if (!ticket) {
      await db
        .from("email_outbox")
        .update({ status: "cancelled", last_error: "Ticket no longer exists." })
        .eq("id", row.id);
      result.skipped++;
      continue;
    }

    const profile = row.recipient_profile_id
      ? profileMap.get(row.recipient_profile_id)
      : undefined;
    const contact = row.recipient_contact_id
      ? contactMap.get(row.recipient_contact_id)
      : undefined;
    // Live chat: no email copy while the member is in the chat window
    if (
      ticket.source === "chat" &&
      row.event === "public_reply" &&
      contact &&
      Date.now() - (chatSeen.get(ticket.id) ?? 0) < 60_000
    ) {
      await cancel(row.id, "Member saw the reply in the live chat.");
      continue;
    }
    // Live chat: tell staff about new chat messages at most every 15 minutes
    if (ticket.source === "chat" && row.event === "client_reply") {
      const k = `${ticket.id}:${row.recipient_email}`;
      const { count } = await db
        .from("email_outbox")
        .select("id", { count: "exact", head: true })
        .eq("ticket_id", ticket.id)
        .eq("event", "client_reply")
        .eq("recipient_email", row.recipient_email)
        .eq("status", "sent")
        .gt("sent_at", new Date(Date.now() - 15 * 60_000).toISOString());
      if (notifiedChat.has(k) || (count ?? 0) > 0) {
        await cancel(row.id, "Already told about this chat in the last 15 minutes.");
        continue;
      }
      notifiedChat.add(k);
    }

    const payload = (row.payload ?? {}) as {
      comment_id?: string;
      old_status?: string;
      new_status?: string;
      on_create?: boolean;
      watcher?: boolean;
    };
    // CC watchers are treated like clients (no sign-in link, client wording).
    const isWatcher = payload.watcher === true;
    const toClient =
      isWatcher || Boolean(contact) || profile?.role === "requester";
    const c = payload.comment_id
      ? commentMap.get(payload.comment_id)
      : undefined;
    const comment = c
      ? {
          body: c.body,
          authorName:
            authorName.get(c.author_id ?? c.author_contact_id ?? "") ??
            "Our team",
        }
      : row.event === "resolved"
        ? (resolutionNotes.get(ticket.id) ?? null)
        : null;

    const email = renderEmail({
      event: row.event as EmailEvent,
      ticket,
      toClient,
      canSignIn: !contact && !isWatcher,
      recipientName: isWatcher ? "" : contact?.name || profile?.full_name || "",
      appUrl: publicEnv.appUrl,
      timeZone: cfg.timeZone,
      payload,
      comment,
    });

    // Keep client emails in the same thread as their original message.
    const headers: Record<string, string> = {
      "X-MyTaskSpot-Ticket": ticket.ticket_key,
    };
    if (toClient && ticket.email_message_id) {
      headers["In-Reply-To"] = ticket.email_message_id;
      headers["References"] = ticket.email_message_id;
    }

    const { data, error: sendError } = await resend.emails.send(
      {
        from: cfg.from,
        to: row.recipient_email,
        subject: email.subject,
        html: email.html,
        text: email.text,
        replyTo: cfg.supportAddress ?? undefined,
        headers,
      },
      { idempotencyKey: `mts-outbox-${row.id}-${row.attempts}` },
    );

    const attempts = row.attempts + 1;
    if (sendError || !data) {
      const message = sendError?.message ?? "Unknown send error";
      const giveUp = attempts >= MAX_ATTEMPTS;
      await db
        .from("email_outbox")
        .update({
          status: giveUp ? "failed" : "pending",
          attempts,
          last_error: message.slice(0, 1000),
          // exponential backoff: 2, 4, 8, 16 minutes
          next_attempt_at: new Date(
            Date.now() + 2 ** attempts * 60_000,
          ).toISOString(),
        })
        .eq("id", row.id);
      if (giveUp) result.failed++;
      else result.retrying++;
    } else {
      await db
        .from("email_outbox")
        .update({
          status: "sent",
          attempts,
          provider_message_id: data.id,
          sent_at: new Date().toISOString(),
          last_error: null,
        })
        .eq("id", row.id);
      result.sent++;
    }
    await sleep(120);
  }

  return result;
}
