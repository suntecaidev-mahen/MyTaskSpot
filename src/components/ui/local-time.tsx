"use client";

import { useNow } from "@/lib/use-now";

type Props = {
  iso: string | null | undefined;
  /** "datetime" (default), "date", or "relative" */
  format?: "datetime" | "date" | "relative";
  className?: string;
};

/**
 * Fixed locale so the server and the browser format dates the same way
 * ("1 Dec 2026, 11:13 am"). Using the browser's own locale made the server
 * HTML ("1 Dec 2026") differ from the browser ("Dec 1, 2026") -> hydration error.
 */
const LOCALE = "en-GB";

function formatAbsolute(d: Date, fmt: "datetime" | "date", timeZone?: string) {
  return d.toLocaleString(LOCALE, {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(fmt === "datetime" ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}

function formatRelative(d: Date, now: number) {
  const diff = Math.round((d.getTime() - now) / 60000);
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 1) return "just now";
  if (abs < 60) return rtf.format(diff, "minute");
  if (abs < 1440) return rtf.format(Math.round(diff / 60), "hour");
  if (abs < 43200) return rtf.format(Math.round(diff / 1440), "day");
  return formatAbsolute(d, "date");
}

/**
 * Shows a timestamp in the viewer's own time zone. The server renders UTC;
 * the browser swaps in local time after hydration.
 */
export function LocalTime({ iso, format = "datetime", className }: Props) {
  const now = useNow(null);
  const isClient = now !== null;
  if (!iso) return <span className={className}>—</span>;
  const d = new Date(iso);

  const text =
    format === "relative"
      ? isClient
        ? formatRelative(d, now)
        : formatAbsolute(d, "date", "UTC")
      : formatAbsolute(d, format, isClient ? undefined : "UTC");

  return (
    <time
      dateTime={iso}
      title={isClient ? d.toLocaleString(LOCALE) : undefined}
      className={className}
    >
      {text}
    </time>
  );
}
