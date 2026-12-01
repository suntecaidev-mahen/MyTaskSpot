// TEMPORARY speed diagnostic: timings only, no data. Remove after use.
import { createClient as createSb } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function GET() {
  const sb = createSb(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    auth: { persistSession: false },
  });
  const times: number[] = [];
  for (let i = 0; i < 5; i++) {
    const s = performance.now();
    await sb.from("priority_settings").select("priority").limit(1);
    times.push(Math.round(performance.now() - s));
  }
  const s = performance.now();
  await fetch(`${publicEnv.supabaseUrl}/auth/v1/settings`, {
    headers: { apikey: publicEnv.supabaseAnonKey },
  });
  const auth = Math.round(performance.now() - s);
  return Response.json(
    { vercelRegion: process.env.VERCEL_REGION ?? "local", dbQueryMs: times, authMs: auth },
    { headers: { "Cache-Control": "no-store" } },
  );
}
