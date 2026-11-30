import {
  Repeat,
  Mail,
  CalendarClock,
  Layers,
  MessageCircle,
} from "lucide-react";
import {
  PRIORITY_LABELS,
  SOURCE_LABELS,
  STATUS_LABELS,
  SUPPORT_TEAMS,
  levelLabel,
} from "@/lib/labels";
import { cn } from "@/lib/utils";
import type {
  SupportLevel,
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

/** Colours for the support buckets (board column headers + badges). */
export const LEVEL_STYLES: Record<
  SupportLevel,
  { badge: string; head: string; dot: string }
> = {
  L1: {
    badge: "bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-200",
    head: "from-teal-500 to-cyan-600",
    dot: "bg-teal-500",
  },
  L2: {
    badge: "bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200",
    head: "from-violet-500 to-indigo-600",
    dot: "bg-violet-500",
  },
  L3: {
    badge: "bg-fuchsia-50 text-fuchsia-700 ring-1 ring-inset ring-fuchsia-200",
    head: "from-fuchsia-500 to-pink-600",
    dot: "bg-fuchsia-500",
  },
};

export function LevelBadge({
  level,
  showTeam = false,
  className,
}: {
  level: SupportLevel;
  showTeam?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(badge, LEVEL_STYLES[level].badge, className)}
      title={`${level} – ${SUPPORT_TEAMS[level]}`}
    >
      <Layers className="size-3" aria-hidden="true" />
      {showTeam ? levelLabel(level) : level}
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
  const Icon =
    source === "email"
      ? Mail
      : source === "chat"
        ? MessageCircle
        : CalendarClock;
  return (
    <span
      className={cn(
        badge,
        "bg-page text-muted ring-line font-medium ring-1 ring-inset",
        className,
      )}
    >
      <Icon className="size-3" aria-hidden="true" />
      {SOURCE_LABELS[source]}
    </span>
  );
}
