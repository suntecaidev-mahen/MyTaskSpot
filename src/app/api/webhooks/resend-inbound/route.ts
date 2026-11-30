import { NextResponse, type NextRequest } from "next/server";
import { emailConfig, getResend } from "@/lib/email/config";
import {
  processInboundEmail,
  type ReceivedEventData,
} from "@/lib/email/inbound";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Resend "email.received" webhook -> new ticket or reply on an existing ticket.
 * Configure in Resend: Webhooks -> Add -> URL https://<your-app>/api/webhooks/resend-inbound,
 * event "email.received". Requests are verified with RESEND_WEBHOOK_SECRET.
 */
export async function POST(request: NextRequest) {
  const { webhookSecret, apiKey } = emailConfig();
  if (!webhookSecret || !apiKey) {
    return NextResponse.json(
      { error: "Inbound email is not configured." },
      { status: 503 },
    );
  }

  // Must use the raw body for signature verification.
  const payload = await request.text();
  let event: { type: string; data: unknown };
  try {
    event = getResend().webhooks.verify({
      payload,
      headers: {
        id: request.headers.get("svix-id") ?? "",
        timestamp: request.headers.get("svix-timestamp") ?? "",
        signature: request.headers.get("svix-signature") ?? "",
      },
      webhookSecret,
    }) as { type: string; data: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }

  if (event.type !== "email.received") {
    return NextResponse.json({ ok: true, ignored: event.type });
  }

  try {
    const outcome = await processInboundEmail(event.data as ReceivedEventData);
    return NextResponse.json({ ok: true, outcome });
  } catch (e) {
    console.error("Inbound email failed", e);
    // 500 makes Resend retry; the email is de-duplicated by its id.
    return NextResponse.json({ error: "Processing failed." }, { status: 500 });
  }
}
