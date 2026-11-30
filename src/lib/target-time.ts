import type { TargetState, TicketStatus } from "@/types/database";

export type TargetInput = {
  status: TicketStatus;
  target_at: string;
  created_at: string;
  hold_started_at: string | null;
  total_hold_seconds: number;
};

export type TargetInfo = {
  state: TargetState;
  /** ms until target (negative when overdue). For paused tickets: time left when paused. */
  remainingMs: number;
};

/**
 * Same rules as tickets_view.target_state in the database, computed in the
 * browser so countdowns can tick live.
 */
export function computeTarget(
  t: TargetInput,
  now: number,
  dueSoonRatio = 0.25,
): TargetInfo {
  const target = Date.parse(t.target_at);
  const created = Date.parse(t.created_at);

  if (t.status === "resolved" || t.status === "closed") {
    return { state: "done", remainingMs: target - now };
  }
  if (t.status === "on_hold") {
    const pausedAt = t.hold_started_at ? Date.parse(t.hold_started_at) : now;
    return { state: "paused", remainingMs: target - pausedAt };
  }

  const remainingMs = target - now;
  if (remainingMs <= 0) return { state: "overdue", remainingMs };

  const windowMs = target - created - t.total_hold_seconds * 1000;
  if (remainingMs <= windowMs * dueSoonRatio)
    return { state: "due_soon", remainingMs };

  return { state: "on_track", remainingMs };
}

/** "3d 4h", "2h 15m", "45m", "<1m" */
export function formatDuration(ms: number): string {
  const totalMin = Math.floor(Math.abs(ms) / 60000);
  if (totalMin < 1) return "<1m";
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return h ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

/** Hours -> friendly label, e.g. 4 -> "4 hours", 72 -> "3 days". */
export function formatHours(hours: number): string {
  if (hours % 24 === 0 && hours >= 24) {
    const d = hours / 24;
    return `${d} day${d === 1 ? "" : "s"}`;
  }
  return `${hours} hour${hours === 1 ? "" : "s"}`;
}
