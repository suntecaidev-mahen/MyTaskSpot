import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

async function signOutAndRedirect(request: NextRequest, query = "") {
  const supabase = await createClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(
    new URL(`/login${query}`, request.nextUrl.origin),
    { status: 303 },
  );
}

/** Normal sign-out (form POST from the user menu). */
export async function POST(request: NextRequest) {
  return signOutAndRedirect(request);
}

/** Used only to eject deactivated users (see requireUser in lib/auth.ts). */
export async function GET(request: NextRequest) {
  const reason = request.nextUrl.searchParams.get("reason");
  return signOutAndRedirect(
    request,
    reason === "inactive" ? "?error=inactive" : "",
  );
}
