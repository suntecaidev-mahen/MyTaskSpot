import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/utils";

const OTP_TYPES: EmailOtpType[] = [
  "invite",
  "recovery",
  "signup",
  "magiclink",
  "email_change",
  "email",
];

/**
 * Landing point for links in Supabase auth emails (invite, password reset).
 *
 * Supports:
 *  - ?token_hash=...&type=invite|recovery   (recommended email templates, see SETUP.md)
 *  - ?code=...                               (PKCE links, e.g. password reset from this app)
 *  - #access_token=...                       (default templates for invites) -> /auth/hash
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const defaultNext =
    type === "invite" || type === "recovery" ? "/set-password" : "/dashboard";
  const next = safeNextPath(searchParams.get("next"), defaultNext);

  const to = (path: string) =>
    NextResponse.redirect(new URL(path, request.nextUrl.origin));

  if (tokenHash && type && OTP_TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    return error ? to("/login?error=link") : to(next);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    return error ? to("/login?error=link") : to(next);
  }

  if (searchParams.get("error")) {
    return to("/login?error=link");
  }

  // No query params: tokens may be in the URL fragment (#access_token=...),
  // which only the browser can read. Browsers keep the fragment across redirects.
  return to(
    `/auth/hash?next=${encodeURIComponent(next === "/dashboard" ? "/set-password" : next)}`,
  );
}
