import type { RecurrenceFrequency } from "@/types/database";

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

type Schedule = {
  frequency: RecurrenceFrequency;
  interval_count: number;
  weekday: number | null;
  day_of_month: number | null;
  time_of_day: string;
  timezone: string;
};

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

/** "Every Monday at 09:00 (Europe/London)", "Every 2 days at 08:30 (UTC)" ... */
export function describeSchedule(s: Schedule): string {
  const time = s.time_of_day.slice(0, 5);
  const n = s.interval_count;
  let base: string;
  if (s.frequency === "daily") {
    base = n === 1 ? "Every day" : `Every ${n} days`;
  } else if (s.frequency === "weekly") {
    const day = WEEKDAYS[s.weekday ?? 1];
    base = n === 1 ? `Every ${day}` : `Every ${n} weeks on ${day}`;
  } else {
    const dom = s.day_of_month ?? 1;
    const day = dom >= 29 ? `${ordinal(dom)} (or last day)` : ordinal(dom);
    base =
      n === 1 ? `Monthly on the ${day}` : `Every ${n} months on the ${day}`;
  }
  return `${base} at ${time} (${s.timezone})`;
}
