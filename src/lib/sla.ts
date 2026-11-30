import type { PrioritySettingRow, TicketPriority } from "@/types/database";

/** Minutes in one support day for a priority (24h for 24x7, else start-end window). */
export function supportDayMinutes(
  s: Pick<PrioritySettingRow, "support_24x7" | "support_start" | "support_end">,
) {
  if (s.support_24x7) return 1440;
  const [sh, sm] = s.support_start.split(":").map(Number);
  const [eh, em] = s.support_end.split(":").map(Number);
  const m = eh * 60 + em - (sh * 60 + sm);
  return m > 0 ? m : 1440;
}

/** 240 -> "4 hrs", 1080 (9h days) -> "2 days", 600 -> "1 day 1 hr". */
export function formatSlaDuration(
  minutes: number | null | undefined,
  dayMinutes: number,
): string {
  if (!minutes || minutes <= 0) return "—";
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  // Express in hours when under one support day, otherwise days (+hours).
  if (minutes < dayMinutes) {
    const h = minutes / 60;
    return Number.isInteger(h)
      ? plural(h, "hr")
      : `${Math.round(h * 10) / 10} hrs`;
  }
  const days = Math.floor(minutes / dayMinutes);
  const restH = Math.round(((minutes % dayMinutes) / 60) * 10) / 10;
  return restH
    ? `${plural(days, "day")} ${plural(restH, "hr")}`
    : plural(days, "day");
}

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "24×7" or "8:30–17:30, Mon–Sat" */
export function describeSupportHours(
  s: Pick<
    PrioritySettingRow,
    "support_24x7" | "support_days" | "support_start" | "support_end"
  >,
): string {
  if (s.support_24x7) return "24×7";
  const days = [...s.support_days].sort((a, b) => a - b);
  let dayText = days.map((d) => DAY_SHORT[d]).join(", ");
  const contiguous =
    days.length > 1 && days.every((d, i) => i === 0 || d === days[i - 1] + 1);
  if (days.length === 7) dayText = "Sun–Sat";
  else if (contiguous)
    dayText = `${DAY_SHORT[days[0]]}–${DAY_SHORT[days[days.length - 1]]}`;
  return `${s.support_start.slice(0, 5)}–${s.support_end.slice(0, 5)}, ${dayText}`;
}

export type SlaSummary = {
  response: string;
  initial: string;
  final: string;
  hours: string;
};

export function slaSummaries(
  rows: PrioritySettingRow[],
): Record<TicketPriority, SlaSummary> {
  const out = {} as Record<TicketPriority, SlaSummary>;
  for (const r of rows) {
    const day = supportDayMinutes(r);
    out[r.priority] = {
      response: formatSlaDuration(r.response_minutes, day),
      initial: formatSlaDuration(r.initial_minutes, day),
      final: formatSlaDuration(
        r.final_minutes ?? Number(r.target_hours) * 60,
        day,
      ),
      hours: describeSupportHours(r),
    };
  }
  return out;
}
