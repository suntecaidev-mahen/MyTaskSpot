import "server-only";
import { createClient } from "@/lib/supabase/server";
import {
  ISSUE_TYPE_LABEL,
  PRIORITIES,
  STATUSES,
  STATUS_LABELS,
  PRIORITY_LABELS,
} from "@/lib/labels";
import type { TicketPriority, TicketStatus } from "@/types/database";

export type ReportFilters = {
  /** words the ticket title must contain ("" = any) */
  title: string;
  issueType: "" | "first_time" | "recurring";
  /** YYYY-MM-DD in the SLA time zone (inclusive) */
  from: string;
  to: string;
  status: "" | "active" | "done" | TicketStatus;
  priority: "" | TicketPriority;
};

export type ReportRow = {
  ticketNo: string;
  created: string;
  createdBy: string;
  title: string;
  issueType: string;
  shortDescription: string;
  closed: string;
  priority: string;
  status: string;
};

export const REPORT_COLUMNS: {
  key: keyof ReportRow;
  label: string;
  width: number;
}[] = [
  { key: "ticketNo", label: "Ticket No.", width: 12 },
  { key: "created", label: "Created (date & time)", width: 20 },
  { key: "createdBy", label: "Created by", width: 24 },
  { key: "title", label: "Title", width: 36 },
  { key: "issueType", label: "Issue type", width: 12 },
  { key: "shortDescription", label: "Short description", width: 50 },
  { key: "closed", label: "Closed date", width: 20 },
];

const first = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? "";
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export function parseReportFilters(
  sp: Record<string, string | string[] | undefined>,
): ReportFilters {
  const issueType = first(sp.issue_type);
  const status = first(sp.status);
  const priority = first(sp.priority);
  return {
    title: first(sp.title).replace(/\s+/g, " ").trim().slice(0, 100),
    issueType:
      issueType === "first_time" || issueType === "recurring" ? issueType : "",
    from: isDate(first(sp.from)) ? first(sp.from) : "",
    to: isDate(first(sp.to)) ? first(sp.to) : "",
    status:
      status === "active" ||
      status === "done" ||
      (STATUSES as string[]).includes(status)
        ? (status as ReportFilters["status"])
        : "",
    priority: (PRIORITIES as string[]).includes(priority)
      ? (priority as TicketPriority)
      : "",
  };
}

export function reportQueryString(f: ReportFilters) {
  const p = new URLSearchParams();
  if (f.title) p.set("title", f.title);
  if (f.issueType) p.set("issue_type", f.issueType);
  if (f.from) p.set("from", f.from);
  if (f.to) p.set("to", f.to);
  if (f.status) p.set("status", f.status);
  if (f.priority) p.set("priority", f.priority);
  return p.toString();
}

/** Offset (ms) of a time zone from UTC at a given instant. */
function tzOffsetMs(utcMs: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return (
    Date.UTC(
      get("year"),
      get("month") - 1,
      get("day"),
      get("hour"),
      get("minute"),
      get("second"),
    ) - utcMs
  );
}

/** Midnight at the start of `date` (YYYY-MM-DD) in `timeZone`, as an ISO UTC string. */
function zonedStartOfDay(date: string, timeZone: string, addDays = 0) {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d + addDays);
  return new Date(guess - tzOffsetMs(guess, timeZone)).toISOString();
}

export function formatInZone(iso: string | null, timeZone: string) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", {
    timeZone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function describeFilters(f: ReportFilters) {
  const bits = [
    ...(f.title ? [`Title contains: "${f.title}"`] : []),
    `Issue type: ${f.issueType ? ISSUE_TYPE_LABEL(f.issueType === "recurring") : "All"}`,
    `Created: ${f.from || "any"} to ${f.to || "any"}`,
    `Status: ${
      f.status === "active"
        ? "Active"
        : f.status === "done"
          ? "Resolved or closed"
          : f.status
            ? STATUS_LABELS[f.status]
            : "All"
    }`,
    `Priority: ${f.priority ? `${f.priority} ${PRIORITY_LABELS[f.priority]}` : "All"}`,
  ];
  return bits.join(" · ");
}

/**
 * Tickets for the report. Runs as the signed-in user, so Row Level Security
 * limits requesters to their own tickets.
 */
export async function fetchReport(filters: ReportFilters, limit: number) {
  const supabase = await createClient();
  const { data: tzData } = await supabase.rpc("sla_tz");
  const timeZone =
    typeof tzData === "string" && tzData ? tzData : "Asia/Singapore";

  let q = supabase
    .from("tickets_view")
    .select(
      "ticket_key, created_at, reporter_name, contact_name, contact_email, title, is_recurring, description, closed_at, resolved_at, priority, status",
      { count: "exact" },
    );

  if (filters.title) {
    // "contains" match, case-insensitive; wildcard characters are taken literally
    const safe = filters.title.replace(/[\\%_*]/g, (c) => (c === "*" ? " " : `\\${c}`)).trim();
    if (safe) q = q.ilike("title", `%${safe}%`);
  }
  if (filters.issueType)
    q = q.eq("is_recurring", filters.issueType === "recurring");
  if (filters.from)
    q = q.gte("created_at", zonedStartOfDay(filters.from, timeZone));
  if (filters.to)
    q = q.lt("created_at", zonedStartOfDay(filters.to, timeZone, 1));
  if (filters.status === "active")
    q = q.in("status", ["open", "in_progress", "on_hold"]);
  else if (filters.status === "done")
    q = q.in("status", ["resolved", "closed"]);
  else if (filters.status) q = q.eq("status", filters.status);
  if (filters.priority) q = q.eq("priority", filters.priority);

  const { data, count, error } = await q
    .order("created_at", { ascending: true })
    .range(0, limit - 1);
  if (error) throw new Error(`Could not load report: ${error.message}`);

  const rows: ReportRow[] = (data ?? []).map((t) => {
    const desc = (t.description ?? "").replace(/\s+/g, " ").trim();
    return {
      ticketNo: t.ticket_key,
      created: formatInZone(t.created_at, timeZone),
      createdBy: t.contact_name || t.contact_email || t.reporter_name || "—",
      title: t.title,
      issueType: ISSUE_TYPE_LABEL(t.is_recurring),
      shortDescription:
        desc.length > 150 ? `${desc.slice(0, 150).trimEnd()}…` : desc,
      closed: formatInZone(t.closed_at ?? t.resolved_at, timeZone),
      priority: `${t.priority} ${PRIORITY_LABELS[t.priority as TicketPriority]}`,
      status: STATUS_LABELS[t.status as TicketStatus],
    };
  });

  return { rows, total: count ?? rows.length, timeZone };
}
