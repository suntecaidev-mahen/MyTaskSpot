export { clsx as cn } from "clsx";

/**
 * Only allow same-site relative redirect targets (prevents open redirects
 * like ?next=https://evil.example).
 */
export function safeNextPath(
  next: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (
    !next ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.startsWith("/\\")
  ) {
    return fallback;
  }
  return next;
}

/** Turn a Supabase/Postgres error into a short message safe to show users. */
export function friendlyError(
  error: { message?: string; code?: string } | null | undefined,
): string {
  if (!error) return "Something went wrong. Please try again.";
  const msg = error.message ?? "";
  if (
    error.code === "42501" ||
    /row-level security|permission denied/i.test(msg)
  ) {
    // Our own trigger messages are already user-friendly.
    if (/^(Only|You can only|Requesters can only|Your account)/.test(msg))
      return msg;
    return "You don't have permission to do that.";
  }
  if (/MyTaskSpot needs at least one active Admin/.test(msg)) return msg;
  if (/time zone .* not recognized/i.test(msg)) return "Unknown time zone.";
  return msg || "Something went wrong. Please try again.";
}
