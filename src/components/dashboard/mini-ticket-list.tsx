import Link from "next/link";
import { PriorityBadge } from "@/components/tickets/badges";
import { TargetIndicator } from "@/components/tickets/target-indicator";
import type { TicketListItem } from "@/lib/data/tickets";

/** Compact ticket rows for dashboard panels. */
export function MiniTicketList({
  tickets,
  dueSoonRatio,
  serverNow,
  empty,
}: {
  tickets: TicketListItem[];
  dueSoonRatio: number;
  serverNow: number;
  empty: string;
}) {
  if (tickets.length === 0)
    return <p className="text-muted py-6 text-center text-sm">{empty}</p>;

  return (
    <ul className="divide-line -mx-2 divide-y">
      {tickets.map((t) => (
        <li key={t.id}>
          <Link
            href={`/tickets/${t.ticket_key}`}
            className="hover:bg-page flex flex-col gap-1.5 rounded-lg px-2 py-2.5 sm:flex-row sm:items-center sm:gap-3"
          >
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <PriorityBadge priority={t.priority} />
              <span className="text-muted font-mono text-xs">
                {t.ticket_key}
              </span>
              <span className="text-ink truncate text-sm font-medium">
                {t.title}
              </span>
            </span>
            <span className="shrink-0">
              <TargetIndicator
                ticket={t}
                dueSoonRatio={dueSoonRatio}
                serverNow={serverNow}
              />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
