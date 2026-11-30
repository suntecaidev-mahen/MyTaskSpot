import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { emailConfig } from "@/lib/email/config";
import { dispatchPendingEmails } from "@/lib/email/dispatch";

export const runtime = "nodejs";
export const maxDuration = 60;

function authorized(request: NextRequest) {
  const secret = emailConfig().cronSecret;
  if (!secret || secret.length < 16) return false;
  const given =
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Sends queued emails. Called every minute by Supabase pg_cron (see
 * supabase/migrations/005_cron_jobs.sql) with "Authorization: Bearer <CRON_SECRET>".
 */
async function handle(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await dispatchPendingEmails();
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    console.error("Email dispatch failed", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Dispatch failed" },
      { status: 500 },
    );
  }
}

export const POST = handle;
export const GET = handle;
