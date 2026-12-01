import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AvatarStyle, UserRole } from "@/types/database";

export type CurrentUser = {
  id: string;
  email: string;
  /** Profile name, or a friendly name made from the email ("mahendran.apmi@…" → "Mahendran Apmi"). */
  fullName: string;
  /** false = no name saved on the profile yet */
  hasName: boolean;
  /** Profile picture choice (013); "initials" until chosen */
  avatar: AvatarStyle;
  role: UserRole;
  isActive: boolean;
  isAvailable: boolean;
};

/** "mahendran.apmi@gmail.com" → "Mahendran Apmi" (used until a name is saved). */
export function nameFromEmail(email: string) {
  const local = email.split("@")[0] ?? "";
  const words = local
    .split(/[._\-+]+/)
    .map((w) => w.replace(/\d+/g, ""))
    .filter(Boolean)
    .slice(0, 3);
  if (!words.length) return email;
  return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(" ");
}

/**
 * The signed-in user with their MyTaskSpot profile, or null.
 * Cached per request, so calling it from several components costs one lookup.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) return null;

  const { data: profile } = await supabase
    .from("profiles")
    // "*" so this keeps working whether or not 013 (avatar) has been run
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (!profile) return null;

  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name.trim() || nameFromEmail(profile.email),
    hasName: Boolean(profile.full_name.trim()),
    avatar: profile.avatar ?? "initials",
    role: profile.role,
    isActive: profile.is_active,
    isAvailable: profile.is_available,
  };
});

/** Require a signed-in, active user (redirects to /login otherwise). */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.isActive) redirect("/auth/signout?reason=inactive");
  return user;
}

/** Require Admin or Customer Service (agent). */
export async function requireStaff(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!isStaff(user.role)) redirect("/dashboard?denied=1");
  return user;
}

/** Require Admin. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/dashboard?denied=1");
  return user;
}

export const isStaff = (role: UserRole) => role === "admin" || role === "agent";
