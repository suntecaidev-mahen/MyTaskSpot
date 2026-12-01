"use client";

import { useCallback, useState, type DragEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  ChevronsLeftRight,
  ExternalLink,
  Lock,
  MessageSquare,
  Pencil,
  Timer,
} from "lucide-react";
import { Avatar } from "@/components/layout/user-menu";
import {
  EscalateDialog,
  type EscalateTarget,
} from "@/components/tickets/escalate-dialog";
import { LEVEL_STYLES, StatusBadge } from "@/components/tickets/badges";
import { CloseTicketDialog } from "./close-dialog";
import type { BoardTicket } from "@/lib/data/board";
import type { StaffOption } from "@/lib/data/tickets";
import { PRIORITY_LABELS, SUPPORT_LEVELS, SUPPORT_TEAMS } from "@/lib/labels";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import type { SupportLevel, TicketPriority } from "@/types/database";

const PRIORITY_DOT: Record<TicketPriority, string> = {
  P0: "bg-danger-600",
  P1: "bg-orange-500",
  P2: "bg-brand-600",
  P3: "bg-slate-400",
};

type ColumnId = SupportLevel | "done";

type Column = {
  id: ColumnId;
  title: string;
  subtitle: string;
  head: string;
  tickets: BoardTicket[];
};

/** "5 hours", "8 months" … */
function span(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60_000));
  const units: [number, string][] = [
    [525_600, "year"],
    [43_200, "month"],
    [10_080, "week"],
    [1_440, "day"],
    [60, "hour"],
    [1, "minute"],
  ];
  for (const [size, name] of units) {
    if (m >= size) {
      const n = Math.floor(m / size);
      return `${n} ${name}${n === 1 ? "" : "s"}`;
    }
  }
  return "less than a minute";
}

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export function TicketBoard({
  active,
  resolved,
  closed,
  staff,
  canEscalate,
  serverNow,
}: {
  active: BoardTicket[];
  resolved: BoardTicket[];
  closed: BoardTicket[];
  staff: StaffOption[];
  canEscalate: boolean;
  serverNow: number;
}) {
  const now = useNow(serverNow);
  const [collapsed, setCollapsed] = useState<Set<ColumnId>>(() => new Set<ColumnId>());
  const [dialog, setDialog] = useState<{
    ticket: EscalateTarget;
    level?: SupportLevel;
  } | null>(null);
  const [closing, setClosing] = useState<BoardTicket | null>(null);
  const closeClosing = useCallback(() => setClosing(null), []);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<ColumnId | null>(null);
  const closeDialog = useCallback(() => setDialog(null), []);

  const columns: Column[] = [
    ...SUPPORT_LEVELS.map((l) => ({
      id: l,
      title: `${l} Bucket`,
      subtitle: SUPPORT_TEAMS[l],
      head: LEVEL_STYLES[l].head,
      tickets: active.filter((t) => t.support_level === l),
    })),
    {
      id: "done",
      title: "Closed Bucket",
      subtitle: canEscalate ? "Drop a card here to close it" : "Resolved & closed",
      head: "from-emerald-500 to-slate-600",
      tickets: [...resolved, ...closed]
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .slice(0, 60),
    },
  ];

  const toggle = (id: ColumnId) =>
    setCollapsed((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const isLevel = (id: ColumnId): id is SupportLevel =>
    (SUPPORT_LEVELS as string[]).includes(id);

  const onDrop = (e: DragEvent, col: ColumnId) => {
    e.preventDefault();
    setOver(null);
    const t = active.find((x) => x.id === dragId);
    setDragId(null);
    if (!t) return;
    if (col === "done") {
      setClosing(t);
      return;
    }
    if (!isLevel(col) || col === t.support_level) return;
    setDialog({ ticket: t, level: col });
  };

  return (
    <>
      <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex min-h-[70vh] gap-3">
          {columns.map((col) => {
            const isCollapsed = collapsed.has(col.id);
            const dragged = dragId ? active.find((x) => x.id === dragId) : undefined;
            const droppable =
              canEscalate &&
              Boolean(dragged) &&
              (col.id === "done" || (isLevel(col.id) && dragged?.support_level !== col.id));

            if (isCollapsed) {
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => toggle(col.id)}
                  onDragOver={(e) => {
                    if (droppable) {
                      e.preventDefault();
                      setOver(col.id);
                    }
                  }}
                  onDragLeave={() => setOver(null)}
                  onDrop={(e) => onDrop(e, col.id)}
                  title={`Show ${col.title}`}
                  className={cn(
                    "flex w-14 shrink-0 flex-col items-center gap-3 rounded-2xl bg-slate-100 py-4 ring-1 ring-slate-200 transition-colors hover:bg-slate-200/70",
                    over === col.id && "bg-brand-50 ring-brand-600 ring-2",
                  )}
                >
                  <span
                    className={cn(
                      "size-3 rounded-full bg-gradient-to-br",
                      col.head,
                    )}
                  />
                  <span className="text-ink text-sm font-bold [writing-mode:vertical-rl]">
                    {col.title}
                    <span className="text-muted ml-2 font-semibold">
                      {col.tickets.length}
                    </span>
                  </span>
                </button>
              );
            }

            return (
              <section
                key={col.id}
                aria-label={`${col.title} – ${col.subtitle}`}
                onDragOver={(e) => {
                  if (droppable) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setOver(col.id);
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node))
                    setOver(null);
                }}
                onDrop={(e) => onDrop(e, col.id)}
                className={cn(
                  "flex min-w-72 flex-1 basis-0 flex-col rounded-2xl bg-slate-100/90 ring-1 ring-slate-200 transition-shadow",
                  over === col.id && "ring-brand-600 bg-brand-50 ring-2",
                )}
              >
                <header
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-t-2xl bg-gradient-to-r px-4 py-3 text-white",
                    col.head,
                  )}
                >
                  <div className="min-w-0">
                    <h2 className="truncate font-bold">
                      {col.title}{" "}
                      <span className="ml-1 rounded-full bg-white/25 px-2 py-0.5 text-xs">
                        {col.tickets.length}
                      </span>
                    </h2>
                    <p className="truncate text-xs text-white/85">
                      {col.subtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggle(col.id)}
                    className="rounded-lg p-1.5 text-white/85 hover:bg-white/20 hover:text-white"
                    title="Collapse column"
                  >
                    <ChevronsLeftRight className="size-4" aria-hidden="true" />
                    <span className="sr-only">Collapse {col.title}</span>
                  </button>
                </header>

                <div className="flex max-h-[75vh] flex-1 flex-col gap-3 overflow-y-auto p-3">
                  {col.tickets.length === 0 ? (
                    <p className="text-muted py-8 text-center text-sm">
                      {droppable ? "Drop here to move" : "No tickets"}
                    </p>
                  ) : (
                    col.tickets.map((t) => (
                      <Card
                        key={t.id}
                        t={t}
                        now={now}
                        draggable={canEscalate && isLevel(col.id)}
                        dragging={dragId === t.id}
                        onDragStart={() => setDragId(t.id)}
                        onDragEnd={() => {
                          setDragId(null);
                          setOver(null);
                        }}
                        onEscalate={
                          canEscalate && isLevel(col.id)
                            ? () => setDialog({ ticket: t })
                            : undefined
                        }
                        onClose={
                          canEscalate && isLevel(col.id)
                            ? () => setClosing(t)
                            : undefined
                        }
                        canEdit={canEscalate}
                      />
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {closing && <CloseTicketDialog ticket={closing} onClose={closeClosing} />}
      {dialog && (
        <EscalateDialog
          ticket={dialog.ticket}
          initialLevel={dialog.level}
          staff={staff}
          onClose={closeDialog}
        />
      )}
    </>
  );
}

function Card({
  t,
  now,
  draggable,
  dragging,
  onDragStart,
  onDragEnd,
  onEscalate,
  onClose,
  canEdit,
}: {
  t: BoardTicket;
  now: number;
  draggable: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onEscalate?: () => void;
  onClose?: () => void;
  canEdit: boolean;
}) {
  const href = `/tickets/${t.ticket_key}`;
  const done = t.status === "resolved" || t.status === "closed";
  const requester = t.contact_name || t.contact_email || t.reporter_name || "Unknown";
  const idleMs = now - Date.parse(t.last_activity_at ?? t.updated_at);
  const stale = !done && idleMs > 3 * 86_400_000;

  return (
    <article
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", t.id);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      className={cn(
        "bg-surface group rounded-xl p-3.5 shadow-sm ring-1 ring-slate-200 transition hover:shadow-md hover:ring-blue-200",
        draggable && "cursor-grab active:cursor-grabbing",
        dragging && "rotate-1 opacity-50",
        t.target_state === "overdue" && "border-l-4 border-l-red-500",
        t.target_state === "due_soon" && "border-l-4 border-l-amber-400",
      )}
    >
      <p className="text-muted mb-0.5 font-mono text-xs">{t.ticket_key}</p>
      <Link
        href={href}
        className="line-clamp-2 font-semibold text-teal-700 hover:text-teal-900 hover:underline"
      >
        {t.title}
      </Link>

      <dl className="text-ink mt-2 space-y-0.5 text-sm">
        <div>
          {done ? "Closed after " : "Open for "}
          {span((done ? Date.parse(t.updated_at) : now) - Date.parse(t.created_at))}
        </div>
        <div>
          <dt className="inline">Ticket owner: </dt>
          <dd className="inline font-medium">
            {t.assignee_name || <span className="text-muted italic">Unassigned</span>}
          </dd>
        </div>
        <div>
          <dt className="inline">Create date: </dt>
          <dd className="inline">{dateFmt.format(new Date(t.created_at))}</dd>
        </div>
      </dl>

      <div className="border-line mt-3 flex items-center justify-between gap-2 border-t pt-2.5">
        <span className="flex items-center gap-1.5 text-sm">
          <span
            aria-hidden="true"
            className={cn("size-2.5 rounded-full", PRIORITY_DOT[t.priority])}
          />
          {PRIORITY_LABELS[t.priority]}
        </span>
        <StatusBadge status={t.status} />
      </div>

      <div className="border-line mt-2.5 flex items-center gap-2 border-t pt-2.5">
        <Avatar name={requester} className="size-7 text-[11px]" />
        <span className="truncate text-sm font-medium text-teal-700">
          {requester}
        </span>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <span
          title="Last activity"
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium ring-1",
            stale
              ? "bg-amber-50 text-amber-800 ring-amber-300"
              : "bg-slate-50 text-slate-700 ring-slate-300",
          )}
        >
          <MessageSquare className="size-3.5" aria-hidden="true" />
          {span(idleMs)} ago
          {stale && <AlertTriangle className="size-3.5 text-amber-500" aria-label="No activity for 3+ days" />}
        </span>
        {t.target_state === "overdue" && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2 py-1 text-xs font-semibold text-red-700 ring-1 ring-red-200">
            <Timer className="size-3.5" aria-hidden="true" /> SLA overdue
          </span>
        )}
        {t.target_state === "due_soon" && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
            <Timer className="size-3.5" aria-hidden="true" /> Due soon
          </span>
        )}
        {done && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
            {t.status === "closed" ? (
              <Lock className="size-3.5" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
            )}
            Was {t.support_level}
          </span>
        )}
      </div>

      <div className="text-muted mt-2.5 flex items-center justify-end gap-1">
        <IconLink href={href} label="Open ticket" icon={ExternalLink} />
        <IconLink href={`${href}#comments`} label="Reply / comment" icon={MessageSquare} />
        {canEdit && <IconLink href={`${href}/edit`} label="Edit" icon={Pencil} />}
        {onEscalate && (
          <button
            type="button"
            onClick={onEscalate}
            title="Escalate / move level"
            className="rounded-lg p-1.5 text-violet-600 hover:bg-violet-50 hover:text-violet-800"
          >
            <ArrowUpCircle className="size-4" aria-hidden="true" />
            <span className="sr-only">Escalate {t.ticket_key}</span>
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            title="Close / resolve ticket"
            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 hover:text-emerald-800"
          >
            <CheckCircle2 className="size-4" aria-hidden="true" />
            <span className="sr-only">Close {t.ticket_key}</span>
          </button>
        )}
      </div>
    </article>
  );
}

function IconLink({
  href,
  label,
  icon: Icon,
}: {
  href: string;
  label: string;
  icon: typeof ExternalLink;
}) {
  return (
    <Link
      href={href}
      title={label}
      className="hover:bg-page hover:text-ink rounded-lg p-1.5"
    >
      <Icon className="size-4" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </Link>
  );
}
