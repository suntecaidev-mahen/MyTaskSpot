import { Repeat, Mail, CalendarClock } from "lucide-react";
import { PRIORITY_LABELS, STATUS_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type {
  TicketPriority,
  TicketSource,
  TicketStatus,
} from "@/types/database";

const badge =
  "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap";

const PRIORITY_STYLES: Record<TicketPriority, string> = {
  P0: "bg-danger-600 text-white",
  P1: "bg-orange-600 text-white",
  P2: "bg-brand-600 text-white",
  P3: "bg-surface text-muted ring-1 ring-inset ring-line",
};

/** P0 Critical red · P1 Urgent orange · P2 Medium blue · P3 Low grey outline. Always text + colour. */
export function PriorityBadge({
  priority,
  showLabel = false,
  className,
}: {
  priority: TicketPriority;
  showLabel?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(badge, PRIORITY_STYLES[priority], className)}
      title={`${priority} – ${PRIORITY_LABELS[priority]} priority`}
    >
      {priority}
      {showLabel && (
        <span className="font-medium opacity-90">
          · {PRIORITY_LABELS[priority]}
        </span>
      )}
    </span>
  );
}

const STATUS_STYLES: Record<TicketStatus, { cls: string; dot: string }> = {
  open: { cls: "bg-brand-50 text-brand-700", dot: "bg-brand-600" },
  in_progress: { cls: "bg-indigo-50 text-indigo-700", dot: "bg-indigo-500" },
  on_hold: { cls: "bg-slate-100 text-slate-700", dot: "bg-slate-400" },
  resolved: { cls: "bg-green-50 text-green-700", dot: "bg-green-600" },
  closed: { cls: "bg-slate-100 text-slate-500", dot: "bg-slate-300" },
};

export function StatusBadge({
  status,
  className,
}: {
  status: TicketStatus;
  className?: string;
}) {
  const s = STATUS_STYLES[status];
  return (
    <span className={cn(badge, "font-medium", s.cls, className)}>
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", s.dot)} />
      {STATUS_LABELS[status]}
    </span>
  );
}

export function RecurringBadge({
  occurrence,
  className,
}: {
  occurrence?: number | null;
  className?: string;
}) {
  return (
    <span
      className={cn(
        badge,
        "bg-purple-50 font-medium text-purple-700",
        className,
      )}
      title="Recurring issue"
    >
      <Repeat className="size-3" aria-hidden="true" />
      Recurring{occurrence ? ` #${occurrence}` : ""}
    </span>
  );
}

export function SourceBadge({
  source,
  className,
}: {
  source: TicketSource;
  className?: string;
}) {
  if (source === "web") return null;
  const Icon = source === "email" ? Mail : CalendarClock;
  return (
    <span
      className={cn(
        badge,
        "bg-page text-muted ring-line font-medium ring-1 ring-inset",
        className,
      )}
    >
      <Icon className="size-3" aria-hidden="true" />
      {source === "email" ? "Email" : "Scheduled"}
    </span>
  );
}
