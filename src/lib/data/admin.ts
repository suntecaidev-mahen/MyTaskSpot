import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ProfileRow } from "@/types/database";

export type UserStatus = "active" | "invited" | "deactivated";

export type ManagedUser = ProfileRow & {
  status: UserStatus;
  lastSignInAt: string | null;
  invitedAt: string | null;
};

/**
 * All users for the User Master page. Profile data comes through RLS (admin);
 * sign-in / invite timestamps come from the Auth admin API (service role).
 * Call only after requireAdmin().
 */
export async function listManagedUsers(): Promise<{
  users: ManagedUser[];
  authError: string | null;
}> {
  const supabase = await createClient();
  const { data: profiles, error } = await supabase
    .from("profiles")
    .select("*")
    .order("is_active", { ascending: false })
    .order("full_name");
  if (error) throw new Error(`Could not load users: ${error.message}`);

  const authInfo = new Map<
    string,
    { last: string | null; invited: string | null; confirmed: boolean }
  >();
  let authError: string | null = null;
  try {
    const admin = createAdminClient();
    for (let page = 1; page <= 20; page++) {
      const { data, error: listError } = await admin.auth.admin.listUsers({
        page,
        perPage: 1000,
      });
      if (listError) throw listError;
      for (const u of data.users) {
        authInfo.set(u.id, {
          last: u.last_sign_in_at ?? null,
          invited: u.invited_at ?? null,
          confirmed: Boolean(u.email_confirmed_at || u.last_sign_in_at),
        });
      }
      if (data.users.length < 1000) break;
    }
  } catch (e) {
    authError =
      e instanceof Error
        ? e.message
        : "Could not reach the Supabase Auth admin API.";
  }

  return {
    authError,
    users: (profiles ?? []).map((p) => {
      const a = authInfo.get(p.id);
      const status: UserStatus = !p.is_active
        ? "deactivated"
        : a && !a.confirmed
          ? "invited"
          : "active";
      return {
        ...p,
        status,
        lastSignInAt: a?.last ?? null,
        invitedAt: a?.invited ?? null,
      };
    }),
  };
}

export async function getAppSettings() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_settings")
    .select("*")
    .maybeSingle();
  if (error) throw new Error(`Could not load settings: ${error.message}`);
  return data;
}
